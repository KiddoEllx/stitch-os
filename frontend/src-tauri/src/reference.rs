use crate::{background, enhance, raster, separation::Separation, thin, trace};
use crate::{
    export::{choose, Dialog},
    raster::{decode, preview, FILE_TOO_LARGE, MAX_FILE},
};
use image::RgbaImage;
use std::{fs::File, io::Read, sync::Mutex};
use tauri::ipc::Response;

#[derive(Clone, serde::Deserialize)]
struct Preview {
    crop: enhance::Crop,
    settings: enhance::Settings,
    removal: Option<background::Removal>,
    max_colors: Option<u8>,
    #[serde(default)]
    hidden_colors: Vec<[u8; 3]>,
    solo: Option<[u8; 3]>,
    min_width: Option<u8>,
    /// Off for projects saved before container version 10.
    #[serde(default)]
    distinct: bool,
}

struct Masked {
    pick: background::Removal,
    seed: [u8; 4],
    count: u32,
    pixels: RgbaImage,
}

// One entry under the decoder lock. Match exact bytes, never a client-supplied ID.
pub(crate) struct Processed {
    source: Vec<u8>,
    crop: enhance::Crop,
    settings: enhance::Settings,
    preview: RgbaImage,
    full: RgbaImage,
    masked: Option<Masked>,
    separated: Option<Separation>,
}

impl Preview {
    fn validate(&self) -> Result<(), &'static str> {
        self.settings.validate()?;
        let hidden = &self.hidden_colors;
        if (self.max_colors.is_none() && (!hidden.is_empty() || self.solo.is_some()))
            || hidden.len() > 32
            || hidden.windows(2).any(|w| w[0] >= w[1])
        {
            return Err("Invalid color separation.");
        }
        if self.distinct && self.max_colors.is_none() {
            return Err("Invalid color rule.");
        }
        if self.max_colors.is_some_and(|n| !(2..=32).contains(&n)) {
            return Err("Invalid color limit.");
        }
        if self
            .min_width
            .is_some_and(|n| self.max_colors.is_none() || !thin::valid(n))
        {
            return Err("Invalid minimum color width.");
        }
        Ok(())
    }
}

impl Processed {
    /// The crop after removal, at full resolution.
    fn upstream(&self) -> &RgbaImage {
        match &self.masked {
            Some(mask) => &mask.pixels,
            None if self.full.is_empty() => &self.preview,
            None => &self.full,
        }
    }
}

/// Bring the cache up to the labels that the settings ask for, repeating only
/// the operations whose own inputs changed.
fn prepare<'a>(
    cache: &'a mut Option<Processed>,
    bytes: Vec<u8>,
    params: &Preview,
) -> Result<&'a mut Processed, &'static str> {
    params.validate()?;
    let &Preview {
        crop,
        settings,
        removal,
        max_colors,
        min_width,
        distinct,
        ..
    } = params;
    if cache
        .as_ref()
        .is_none_or(|p| p.crop != crop || p.settings != settings || p.source != bytes)
    {
        *cache = None;
        let mut full = RgbaImage::default();
        let preview = enhance::render_with_capture(
            decode(&bytes)?,
            crop,
            settings,
            Some(raster::PREVIEW_EDGE),
            Some(&mut full),
        )?;
        *cache = Some(Processed {
            source: bytes,
            crop,
            settings,
            preview,
            full,
            masked: None,
            separated: None,
        });
    }
    let entry = cache.as_mut().unwrap();
    if entry.masked.as_ref().map(|m| m.pick) != removal {
        entry.separated = None;
        entry.masked = None;
        if let Some(pick) = removal {
            let mut pixels = entry.upstream().clone();
            let (seed, count) = background::remove(&mut pixels, crop, pick)?;
            entry.masked = Some(Masked {
                pick,
                seed,
                count,
                pixels,
            });
        }
    }
    if entry.separated.as_ref().is_some_and(|s| {
        Some(s.limit) != max_colors || s.min_width != min_width || s.distinct != distinct
    }) {
        entry.separated = None;
    }
    if let (Some(limit), None) = (max_colors, &entry.separated) {
        let mut pixels = entry.upstream().clone();
        entry.separated = Some(Separation::build(&mut pixels, limit, min_width, distinct)?);
    }
    Ok(entry)
}

fn process(
    cache: &mut Option<Processed>,
    bytes: Vec<u8>,
    params: Preview,
) -> Result<Vec<u8>, &'static str> {
    let entry = prepare(cache, bytes, &params)?;
    let mut response = Vec::with_capacity(17 + 32 * 7 + 8 + entry.preview.len());
    response.extend(entry.preview.width().to_le_bytes());
    response.extend(entry.preview.height().to_le_bytes());
    if let Some(mask) = &entry.masked {
        response.extend(mask.seed);
        response.extend(mask.count.to_le_bytes());
    }
    if entry.masked.is_none() && entry.separated.is_none() {
        response.extend_from_slice(&entry.preview);
        return Ok(response);
    }
    let mut pixels = entry.upstream().clone();
    if let Some(planes) = &entry.separated {
        planes.render(&mut pixels, &params.hidden_colors, params.solo)?;
        response.push(planes.colors.len() as u8);
        for rgb in &planes.colors {
            response.extend(rgb);
        }
        for count in &planes.counts {
            response.extend(count.to_le_bytes());
        }
        if let Some(cleaned) = planes.cleaned {
            response.extend(cleaned.changed.to_le_bytes());
            response.extend(cleaned.left.to_le_bytes());
        }
    }
    if !entry.full.is_empty() {
        pixels = enhance::render(
            pixels.into(),
            enhance::Crop {
                left: 0,
                top: 0,
                ..params.crop
            },
            enhance::NEUTRAL,
            Some(raster::PREVIEW_EDGE),
        )?;
    }
    response.extend_from_slice(&pixels);
    Ok(response)
}

#[derive(Clone, Copy, serde::Deserialize)]
struct Outline {
    color: [u8; 3],
    min_area_mm2: f64,
    tolerance_mm: f64,
    /// Width and height of one source pixel in the design.
    pixel_mm: [f64; 2],
}

/// Trace the cached full-resolution labels. Little-endian u32 counts of areas,
/// ignored areas, repaired sections, left-out faint pixels and filled holes,
/// then for each area its number of boundaries and their lengths, exterior first. All corners follow as u16
/// pairs in source pixels from the top left of the crop.
fn outline(
    cache: &mut Option<Processed>,
    bytes: Vec<u8>,
    params: Preview,
    outline: Outline,
) -> Result<Vec<u8>, &'static str> {
    if params.max_colors.is_none() {
        return Err("Turn on Limit colors before tracing.");
    }
    if !params.distinct {
        return Err("The earlier color rule can merge different shapes. Use the new color rule before tracing.");
    }
    let entry = prepare(cache, bytes, &params)?;
    let planes = entry
        .separated
        .as_ref()
        .ok_or("Invalid color separation.")?;
    let (traced, faint) = planes.trace(
        entry.upstream(),
        outline.color,
        trace::Options {
            min_area_mm2: outline.min_area_mm2,
            tolerance_mm: outline.tolerance_mm,
            scale: outline.pixel_mm,
        },
    )?;
    let mut response = Vec::new();
    let mut corners = Vec::new();
    for n in [
        traced.areas.len() as u32,
        traced.ignored,
        traced.repaired,
        faint,
        traced.filled,
    ] {
        response.extend(n.to_le_bytes());
    }
    for area in &traced.areas {
        response.extend((area.holes.len() as u32 + 1).to_le_bytes());
        for ring in std::iter::once(&area.exterior).chain(&area.holes) {
            response.extend((ring.len() as u32).to_le_bytes());
            corners.extend(ring.iter().flatten().flat_map(|n| n.to_le_bytes()));
        }
    }
    response.extend(corners);
    Ok(response)
}

/// Read JSON settings from a header. The image bytes are the request body.
fn header<T: serde::de::DeserializeOwned>(
    request: &tauri::ipc::Request<'_>,
    name: &str,
) -> Result<T, &'static str> {
    request
        .headers()
        .get(name)
        .and_then(|header| serde_json::from_slice(header.as_bytes()).ok())
        .ok_or("Invalid enhancement request.")
}

fn image_bytes(request: &tauri::ipc::Request<'_>) -> Result<Vec<u8>, &'static str> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected image bytes.");
    };
    if bytes.len() > MAX_FILE {
        return Err(FILE_TOO_LARGE);
    }
    Ok(bytes.clone())
}

#[tauri::command]
pub async fn enhance_reference(request: tauri::ipc::Request<'_>) -> Result<Response, String> {
    let params = header(&request, "x-enhancement")?;
    let bytes = image_bytes(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut cache = IMPORT.lock().map_err(|_| "Image processing unavailable.")?;
        Ok(Response::new(process(&mut cache, bytes, params)?))
    })
    .await
    .map_err(|_| "Image processing interrupted.")?
}

#[tauri::command]
pub async fn trace_reference(request: tauri::ipc::Request<'_>) -> Result<Response, String> {
    let params = header(&request, "x-enhancement")?;
    let settings = header(&request, "x-trace")?;
    let bytes = image_bytes(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut cache = IMPORT.lock().map_err(|_| "Image processing unavailable.")?;
        Ok(Response::new(outline(&mut cache, bytes, params, settings)?))
    })
    .await
    .map_err(|_| "Tracing interrupted.")?
}

// Bound simultaneous decoder working sets even if the user switches projects.
pub(crate) static IMPORT: Mutex<Option<Processed>> = Mutex::new(None);

pub fn packet(source: &[u8], image: image::DynamicImage) -> Vec<u8> {
    let (width, height) = (image.width(), image.height());
    let pixels = preview(image);
    // Little-endian dimensions, RGBA8 display pixels, then unmodified source bytes.
    let mut bytes = Vec::with_capacity(16 + pixels.len() + source.len());
    for n in [width, height, pixels.width(), pixels.height()] {
        bytes.extend(n.to_le_bytes());
    }
    bytes.extend_from_slice(&pixels);
    bytes.extend_from_slice(source);
    bytes
}

#[tauri::command]
pub async fn import_reference(window: tauri::Window) -> Result<Response, String> {
    #[cfg(windows)]
    let owner = window.hwnd().map_err(|_| "Window unavailable.")?.0 as usize;
    #[cfg(not(windows))]
    let owner = {
        let _ = window;
        0
    };
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = choose(owner, Dialog::Reference)? else {
            return Ok(Response::new(Vec::new()));
        };
        // A cancelled preview may still be finishing. Queue the decode after the picker.
        let mut cache = IMPORT.lock().map_err(|_| "Image processing unavailable.")?;
        const READ_ERROR: &str = "Cannot read this image. Check the file and its permissions.";
        let file = File::open(path).map_err(|_| READ_ERROR)?;
        let metadata = file.metadata().map_err(|_| READ_ERROR)?;
        if !metadata.is_file() {
            return Err("Choose a local PNG or JPEG file.".into());
        }
        if metadata.len() > MAX_FILE as u64 {
            return Err(FILE_TOO_LARGE.into());
        }
        // Keep the read capped even if the file grows after the size check.
        let mut source = Vec::with_capacity(metadata.len() as usize + 1);
        file.take(MAX_FILE as u64 + 1)
            .read_to_end(&mut source)
            .map_err(|_| READ_ERROR)?;
        let image = decode(&source)?;
        if cache.as_ref().is_some_and(|entry| entry.source != source) {
            *cache = None;
        }
        Ok(Response::new(packet(&source, image)))
    })
    .await
    .map_err(|_| "Image import interrupted. Try another PNG or JPEG.")?
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageFormat, Rgba};
    use std::io::Cursor;

    #[test]
    fn quantization_follows_both_masks_and_never_changes_picks() {
        let mut bytes = Cursor::new(Vec::new());
        RgbaImage::from_fn(9, 9, |x, y| {
            let d = x.abs_diff(4).max(y.abs_diff(4));
            let value = if d == 2 {
                0
            } else if d == 1 {
                2
            } else {
                255
            };
            Rgba([value, value, value, 255])
        })
        .write_to(&mut bytes, ImageFormat::Png)
        .unwrap();
        let mut cache = None;
        let mut params = Preview {
            crop: enhance::Crop {
                left: 0,
                top: 0,
                width: 9,
                height: 9,
            },
            settings: enhance::NEUTRAL,
            removal: Some(background::Removal {
                x: 0,
                y: 0,
                mode: background::Mode::Connected,
                tolerance: 0,
            }),
            max_colors: Some(2),
            hidden_colors: vec![],
            solo: None,
            min_width: None,
            distinct: false,
        };
        let mut run = |params: &Preview| {
            process(&mut cache, bytes.get_ref().clone(), params.clone()).unwrap()
        };
        let first = run(&params);
        assert_eq!(
            &first[8..23],
            &[255, 255, 255, 255, 56, 0, 0, 0, 2, 1, 1, 1, 255, 255, 255]
        );
        assert_eq!(&first[23..31], &[24, 0, 0, 0, 1, 0, 0, 0]);
        assert_eq!(&first[31..35], &[255, 255, 255, 0]);
        params.hidden_colors = vec![[1; 3]];
        let hidden = run(&params);
        assert_eq!(hidden[31 + 4 * (2 * 9 + 2) + 3], 0);
        assert_eq!(hidden[31 + 4 * (4 * 9 + 4) + 3], 255);
        params.solo = Some([1; 3]);
        let solo = run(&params);
        assert_eq!(solo[31 + 4 * (2 * 9 + 2) + 3], 255);
        assert_eq!(solo[31 + 4 * (4 * 9 + 4) + 3], 0);
        params.solo = None;
        params.hidden_colors.clear();
        params.max_colors = Some(3);
        assert_eq!(&run(&params)[16..26], &[3, 0, 0, 0, 2, 2, 2, 255, 255, 255]);
        params.max_colors = Some(2);
        assert_eq!(run(&params), first);
        params.removal.as_mut().unwrap().mode = background::Mode::All;
        assert_eq!(&run(&params)[12..23], &[57, 0, 0, 0, 2, 0, 0, 0, 2, 2, 2]);
        params.removal.as_mut().unwrap().x = 3;
        params.removal.as_mut().unwrap().y = 3;
        assert_eq!(&run(&params)[8..16], &[2, 2, 2, 255, 8, 0, 0, 0]);
        params.removal.as_mut().unwrap().tolerance = 255;
        assert_eq!(&run(&params)[12..17], &[81, 0, 0, 0, 0]);
        params.removal = None;
        assert_eq!(run(&params)[8], 2);
        params.max_colors = None;
        assert_eq!(&run(&params)[8..12], &[255; 4]);
        params.hidden_colors = vec![[0; 3]];
        assert!(process(&mut cache, bytes.get_ref().clone(), params.clone()).is_err());
        params.hidden_colors.clear();
        params.min_width = Some(3);
        assert!(process(&mut cache, bytes.get_ref().clone(), params.clone()).is_err());
        params.max_colors = Some(2);
        for n in [0, 1, 4, 9, 255] {
            params.min_width = Some(n);
            assert!(process(&mut cache, bytes.get_ref().clone(), params.clone()).is_err());
        }
        params.min_width = None;
        params.hidden_colors = vec![[0; 3]; 2];
        assert!(process(&mut cache, bytes.get_ref().clone(), params).is_err());
    }

    #[test]
    fn masks_use_the_unscaled_crop_and_reuse_only_identical_inputs() {
        let source = |v| {
            let mut bytes = Cursor::new(Vec::new());
            RgbaImage::from_fn(3074, 1, |x, _| {
                Rgba(if x == 1538 { [v, 0, 0, 127] } else { [255; 4] })
            })
            .write_to(&mut bytes, ImageFormat::Png)
            .unwrap();
            bytes.into_inner()
        };
        let bytes = source(64);
        let mut cache = None;
        let mut params = Preview {
            max_colors: None,
            hidden_colors: vec![],
            solo: None,
            min_width: None,
            distinct: false,
            crop: enhance::Crop {
                left: 1,
                top: 0,
                width: 3072,
                height: 1,
            },
            settings: enhance::Settings {
                gamma: 2.,
                noise: Some(enhance::Noise {
                    method: enhance::Method::Bilateral,
                    strength: 100,
                }),
                ..enhance::NEUTRAL
            },
            removal: Some(background::Removal {
                x: 1538,
                y: 0,
                mode: background::Mode::Connected,
                tolerance: 0,
            }),
        };
        let mut run = |bytes: Vec<u8>, p: &Preview| {
            let ptr = bytes.as_ptr();
            let packet = process(&mut cache, bytes, p.clone()).unwrap();
            let rebuilt = cache.as_ref().unwrap().source.as_ptr() == ptr;
            (packet, rebuilt)
        };
        let (first, rebuilt) = run(bytes.clone(), &params);
        assert!(rebuilt);
        assert_eq!(first.len(), 16 + 1536 * 4);
        assert_eq!(&first[8..16], &[128, 0, 0, 127, 1, 0, 0, 0]);
        assert_eq!(&first[16 + 768 * 4..20 + 768 * 4], &[255, 255, 255, 128]);
        for t in 1..=10 {
            params.removal.as_mut().unwrap().tolerance = t;
            assert_eq!(run(bytes.clone(), &params), (first.clone(), false));
        }
        params.max_colors = Some(2);
        let (limited, rebuilt) = run(bytes.clone(), &params);
        assert!(!rebuilt);
        assert_eq!(&limited[16..20], &[1, 255, 255, 255]);
        assert_eq!(&limited[20..24], &3071_u32.to_le_bytes());
        assert_eq!(&limited[24..], &first[16..]);
        params.hidden_colors = vec![[255; 3]];
        // One row holds no 3 x 3 square, so all pixels are counted and left alone.
        params.min_width = Some(3);
        let (narrow, rebuilt) = run(bytes.clone(), &params);
        assert!(!rebuilt);
        assert_eq!(&narrow[24..32], &[0, 0, 0, 0, 255, 11, 0, 0]);
        assert_eq!(narrow.len(), limited.len() + 8);
        params.min_width = None;
        let (hidden, rebuilt) = run(bytes.clone(), &params);
        assert!(!rebuilt);
        assert!(hidden[24..].as_chunks::<4>().0.iter().all(|p| p[3] == 0));
        params.hidden_colors.clear();
        params.max_colors = None;
        params.settings.gamma = 1.;
        let (next, rebuilt) = run(bytes.clone(), &params);
        assert!(rebuilt);
        assert_eq!(next[8], 64);
        params.crop.left = 2;
        assert!(run(bytes, &params).1);
        let (changed, rebuilt) = run(source(80), &params);
        assert!(rebuilt);
        assert_eq!(changed[8], 80);
    }

    #[test]
    fn minimum_width_runs_before_reduction_and_reuses_the_mask() {
        let mut bytes = Cursor::new(Vec::new());
        // Background, a one-pixel blended edge, then an orange area.
        RgbaImage::from_fn(3072, 8, |x, _| {
            Rgba(match x {
                0..1000 => [40, 80, 80, 255],
                1000 => [54, 38, 49, 255],
                1001..2000 => [255, 69, 0, 255],
                _ => [95, 158, 160, 255],
            })
        })
        .write_to(&mut bytes, ImageFormat::Png)
        .unwrap();
        let mut params = Preview {
            crop: enhance::Crop {
                left: 0,
                top: 0,
                width: 3072,
                height: 8,
            },
            settings: enhance::NEUTRAL,
            removal: Some(background::Removal {
                x: 0,
                y: 0,
                mode: background::Mode::Connected,
                tolerance: 24,
            }),
            max_colors: Some(3),
            hidden_colors: vec![[255, 69, 0]],
            solo: None,
            min_width: None,
            distinct: false,
        };
        let mut cache = None;
        let mut run = |params: &Preview| {
            let packet = process(&mut cache, bytes.get_ref().clone(), params.clone()).unwrap();
            let mask = cache.as_ref().unwrap().masked.as_ref().unwrap();
            (packet, mask.pixels.as_ptr())
        };
        let (off, mask) = run(&params);
        assert_eq!(off[16], 3);
        assert_eq!(&off[26..30], &8_u32.to_le_bytes());
        // The faint line: half of preview column 500 stays visible.
        let line = 16 + 1 + 3 * 7 + 4 * 500 + 3;
        assert!(off[line] > 100);
        params.min_width = Some(3);
        let (on, reused) = run(&params);
        assert_eq!(reused, mask);
        assert_eq!(on[16], 2);
        assert_eq!(&on[23..27], &(1072 * 8_u32).to_le_bytes());
        assert_eq!(&on[27..31], &(1000 * 8_u32).to_le_bytes());
        assert_eq!(&on[31..39], &[8, 0, 0, 0, 0, 0, 0, 0]);
        assert!(on[39..39 + 4 * 1000]
            .as_chunks::<4>()
            .0
            .iter()
            .all(|p| p[3] == 0));
        assert_eq!(run(&params).0, on);
        params.min_width = None;
        assert_eq!(run(&params), (off, mask));
    }

    #[test]
    fn color_rule_changes_replace_only_the_palette() {
        // A large shaded area, a small navy one and a smaller orange one.
        let mut bytes = Cursor::new(Vec::new());
        RgbaImage::from_fn(200, 100, |x, y| {
            Rgba(match (x, y) {
                (0..20, 0..40) => [0, 0, 128, 255],
                (0..20, 60..80) => [255, 108, 70, 255],
                _ => [29 + (x % 9) as u8, 203 + (y % 9) as u8, 187, 255],
            })
        })
        .write_to(&mut bytes, ImageFormat::Png)
        .unwrap();
        let mut params = Preview {
            crop: enhance::Crop {
                left: 0,
                top: 0,
                width: 200,
                height: 100,
            },
            settings: enhance::NEUTRAL,
            removal: None,
            max_colors: Some(3),
            hidden_colors: vec![],
            solo: None,
            min_width: None,
            distinct: false,
        };
        let mut cache = None;
        let mut run = |params: &Preview| {
            process(&mut cache, bytes.get_ref().clone(), params.clone()).unwrap()
        };
        let pixel = |packet: &[u8], x: usize, y: usize| {
            let start = packet.len() - 4 * 200 * 100 + 4 * (y * 200 + x);
            packet[start..start + 4].to_vec()
        };
        let saved = run(&params);
        params.distinct = true;
        let fixed = run(&params);
        assert_eq!(fixed[8], 3);
        assert_eq!(pixel(&fixed, 5, 5), [0, 0, 128, 255]);
        assert_eq!(pixel(&fixed, 5, 70), [255, 108, 70, 255]);
        assert_ne!(saved, fixed);
        params.distinct = false;
        assert_eq!(run(&params), saved);
        params.distinct = true;
        params.max_colors = None;
        assert!(process(&mut cache, bytes.get_ref().clone(), params).is_err());
    }

    /// Areas as (holes, pixels), largest first, then ignored areas.
    struct Found {
        areas: Vec<(usize, i64)>,
        ignored: u32,
        faint: u32,
        filled: u32,
        points: usize,
    }

    fn read(packet: &[u8]) -> Found {
        let words: Vec<_> = packet
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| u32::from_le_bytes(*b))
            .collect();
        let mut next = 5;
        let mut shapes = Vec::new();
        for _ in 0..words[0] {
            let rings = words[next] as usize;
            shapes.push(words[next + 1..next + 1 + rings].to_vec());
            next += 1 + rings;
        }
        let mut corners = words[next..]
            .iter()
            .map(|n| [i64::from(n & 0xffff), i64::from(n >> 16)]);
        let points = corners.len();
        let mut areas: Vec<_> = shapes
            .iter()
            .map(|rings| {
                let mut doubled = 0;
                for &n in rings {
                    let ring: Vec<_> = corners.by_ref().take(n as usize).collect();
                    for (a, b) in ring.iter().zip(ring.iter().cycle().skip(1)) {
                        doubled += a[0] * b[1] - b[0] * a[1];
                    }
                }
                (rings.len() - 1, doubled / 2)
            })
            .collect();
        assert_eq!(corners.len(), 0);
        areas.sort_unstable_by_key(|a| std::cmp::Reverse(a.1));
        Found {
            areas,
            ignored: words[1],
            faint: words[3],
            filled: words[4],
            points,
        }
    }

    fn palette(packet: &[u8], removal: bool) -> Vec<([u8; 3], u32)> {
        let start = if removal { 17 } else { 9 };
        let n = usize::from(packet[start - 1]);
        let (colors, counts) = packet[start..start + 7 * n].split_at(3 * n);
        let counts = counts.as_chunks::<4>().0.iter();
        let colors = colors.as_chunks::<3>().0.iter().copied();
        colors.zip(counts.map(|b| u32::from_le_bytes(*b))).collect()
    }

    fn encoded(image: RgbaImage, format: ImageFormat) -> Vec<u8> {
        let mut bytes = Cursor::new(Vec::new());
        let image = image::DynamicImage::from(image);
        match format {
            // The encoder of the desktop checks also stores no alpha.
            ImageFormat::Jpeg => image.to_rgb8().write_to(&mut bytes, format),
            _ => image.write_to(&mut bytes, format),
        }
        .unwrap();
        bytes.into_inner()
    }

    fn limited(width: u32, height: u32, limit: u8) -> Preview {
        Preview {
            crop: enhance::Crop {
                left: 0,
                top: 0,
                width,
                height,
            },
            settings: enhance::NEUTRAL,
            removal: None,
            max_colors: Some(limit),
            hidden_colors: vec![],
            solo: None,
            min_width: None,
            distinct: true,
        }
    }

    const EXACT: Outline = Outline {
        color: [0; 3],
        min_area_mm2: 0.,
        tolerance_mm: 0.,
        pixel_mm: [0.1; 2],
    };
    const TURQUOISE: [u8; 3] = [29, 211, 187];
    const NAVY: [u8; 3] = [0, 0, 128];
    const ORANGE: [u8; 3] = [255, 108, 70];

    fn closest(colors: &[([u8; 3], u32)], rgb: [u8; 3]) -> ([u8; 3], u32) {
        let distance = |c: [u8; 3]| -> u32 {
            (0..3)
                .map(|i| u32::from(c[i].abs_diff(rgb[i])).pow(2))
                .sum()
        };
        let found = *colors.iter().min_by_key(|c| distance(c.0)).unwrap();
        assert!(distance(found.0) < 400, "{found:?} for {rgb:?}");
        found
    }

    /// Trace a color without limits, then with everyday settings.
    fn trace_twice(
        cache: &mut Option<Processed>,
        bytes: &[u8],
        params: &Preview,
        rgb: [u8; 3],
        pixel_mm: f64,
    ) -> [Found; 2] {
        let packet = process(cache, bytes.to_vec(), params.clone()).unwrap();
        let (color, count) = closest(&palette(&packet, false), rgb);
        let found = [(0., 0.), (1., 0.1)].map(|(min_area_mm2, tolerance_mm)| {
            let options = Outline {
                color,
                min_area_mm2,
                tolerance_mm,
                pixel_mm: [pixel_mm; 2],
            };
            read(&outline(cache, bytes.to_vec(), params.clone(), options).unwrap())
        });
        let total = found[0].areas.iter().map(|a| a.1).sum::<i64>();
        assert_eq!(total, i64::from(count));
        assert_eq!(found[0].faint, 0);
        assert!(found[1].points * 2 < found[0].points + 9);
        found
    }

    #[test]
    fn soft_edges_on_transparency_keep_the_true_size() {
        // A ring of 30 and 22 px and a bar 2.4 px wide, as drawing programs
        // export them: the alpha says how much of each pixel a shape covers.
        let coverage = |x: u32, y: u32| {
            let inside = (0..256).filter(|n| {
                let u = f64::from(x) + (f64::from(n % 16) + 0.5) / 16.;
                let v = f64::from(y) + (f64::from(n / 16) + 0.5) / 16.;
                let r = (u - 40.3).hypot(v - 40.6);
                (22. ..30.).contains(&r) || (90.3..92.7).contains(&u) && (10.2..70.2).contains(&v)
            });
            (inside.count() * 255).div_ceil(256) as u8
        };
        let image = RgbaImage::from_fn(110, 80, |x, y| image::Rgba([0, 0, 1, coverage(x, y)]));
        let visible = image.pixels().filter(|p| p[3] > 0).count() as f64;
        let faint = image.pixels().filter(|p| (1..128).contains(&p[3])).count();
        let bytes = encoded(image, ImageFormat::Png);
        let ring = std::f64::consts::PI * (30. * 30. - 22. * 22.);
        let bar = 2.4 * 60.;
        // Every visible pixel together would be far too large.
        assert!(visible > (ring + bar) * 1.14);
        // Enhancement and a minimum color width leave the alpha alone.
        for (brightness, min_width) in [(0., None), (0.25, None), (0., Some(3))] {
            let mut params = limited(110, 80, 2);
            params.settings.brightness = brightness;
            params.min_width = min_width;
            let mut cache = None;
            let packet = process(&mut cache, bytes.clone(), params.clone()).unwrap();
            let [(color, count)] = palette(&packet, false)[..] else {
                panic!("one color expected")
            };
            assert_eq!(f64::from(count), visible);
            let options = Outline { color, ..EXACT };
            let found = read(&outline(&mut cache, bytes.clone(), params, options).unwrap());
            let [(1, large), (0, small)] = found.areas[..] else {
                panic!("{:?}", found.areas)
            };
            assert!((large as f64 / ring - 1.).abs() < 0.01, "{large} {ring}");
            // A straight side can only fall on a whole pixel. Three columns are
            // covered by 11/16 or more, and the 61st row by less than half.
            assert_eq!(small, 180);
            assert_eq!(found.faint as usize, faint);
        }
    }

    #[test]
    fn pinholes_in_a_logo_are_filled_but_real_openings_and_colors_stay() {
        // A 600 px logo at 100 mm. Each pixel has 0.028 mm².
        let black = image::Rgba([0, 0, 0, 255]);
        let mut image = RgbaImage::from_fn(60, 40, |x, y| {
            let inside = (5..55).contains(&x) && (5..35).contains(&y);
            // An opening of 4 pixels, which is just above the cutoff.
            let opening = (40..42).contains(&x) && (10..12).contains(&y);
            if inside && !opening {
                black
            } else {
                image::Rgba([0; 4])
            }
        });
        image.put_pixel(10, 10, image::Rgba([0; 4]));
        image.put_pixel(15, 10, image::Rgba([0, 0, 0, 90]));
        image.put_pixel(20, 10, image::Rgba([255, 0, 0, 90]));
        image.put_pixel(25, 10, image::Rgba([255, 0, 0, 255]));
        let bytes = encoded(image, ImageFormat::Png);
        let mut cache = None;
        let mut run = |min_area_mm2| {
            let options = Outline {
                min_area_mm2,
                pixel_mm: [1. / 6.; 2],
                ..EXACT
            };
            let params = limited(60, 40, 2);
            read(&outline(&mut cache, bytes.clone(), params, options).unwrap())
        };
        let exact = run(0.);
        assert_eq!((&exact.areas[..], exact.filled), (&[(5, 1492)][..], 0));
        let found = run(0.5);
        assert_eq!((&found.areas[..], found.filled), (&[(2, 1495)][..], 3));
    }

    #[test]
    fn logo_shapes_trace_as_one_large_area_each() {
        let image = crate::quantize::tests::logo(200., 0);
        let bytes = encoded(image, ImageFormat::Png);
        let mut cache = None;
        let mut params = limited(1000, 600, 4);
        for rgb in [NAVY, ORANGE] {
            for found in trace_twice(&mut cache, &bytes, &params, rgb, 0.1) {
                assert_eq!(found.areas.len(), 1);
            }
        }
        // The blend between navy and cream is closest to turquoise, so its
        // pixels form slivers along three sides of the navy bar.
        let [exact, _] = trace_twice(&mut cache, &bytes, &params, TURQUOISE, 0.1);
        let sizes: Vec<_> = exact.areas.iter().map(|a| a.1).collect();
        assert_eq!(sizes, [150_798, 199, 79, 79]);
        params.min_width = Some(3);
        for rgb in [TURQUOISE, NAVY, ORANGE] {
            for found in trace_twice(&mut cache, &bytes, &params, rgb, 0.1) {
                assert_eq!((found.areas.len(), found.areas[0].0), (1, 0));
            }
        }
    }

    #[test]
    fn shapes_of_a_noisy_scan_trace_as_one_large_area_each() {
        // The image of reference.ps1 -Combined, upright: a dark border, three
        // shapes, a 3 px line and 10,000 specks, stored as JPEG.
        let mut image = RgbaImage::from_fn(2000, 1200, |x, y| {
            let [r, g, b] = if (500..1500).contains(&x) && (650..653).contains(&y) {
                NAVY
            } else if (f64::from(x) - 1720.).hypot(f64::from(y) - 650.) < 130. {
                ORANGE
            } else if (250..400).contains(&x) && (500..800).contains(&y) {
                NAVY
            } else if (500..1500).contains(&x) && (400..900).contains(&y) {
                TURQUOISE
            } else if x >= 150 && y >= 80 {
                [244, 239, 226]
            } else {
                [105; 3]
            };
            Rgba([r, g, b, 255])
        });
        let mut seed = 310_u32;
        let mut random = |n: u32| {
            seed ^= seed << 13;
            seed ^= seed >> 17;
            seed ^= seed << 5;
            seed % n
        };
        for i in 0..10_000 {
            let speck = [255 * (i % 2) as u8; 3];
            let [r, g, b] = speck;
            image.put_pixel(random(2000), random(1200), Rgba([r, g, b, 255]));
        }
        let bytes = encoded(image, ImageFormat::Jpeg);
        let mut params = limited(1700, 1000, 4);
        params.crop.left = 200;
        params.crop.top = 100;
        params.settings.noise = Some(enhance::Noise {
            method: enhance::Method::Median,
            strength: 100,
        });
        params.min_width = Some(5);
        let mut cache = None;
        for (rgb, drawn) in [(TURQUOISE, 500_000), (NAVY, 45_000), (ORANGE, 53_093)] {
            for found in trace_twice(&mut cache, &bytes, &params, rgb, 0.05) {
                let [(holes, pixels)] = found.areas[..] else {
                    panic!("{:?}", found.areas)
                };
                assert_eq!(holes, 0);
                assert!((pixels - drawn).abs() < drawn / 50, "{pixels} of {drawn}");
            }
        }
    }

    /// The flower of `large.jpg` in reference.ps1, redrawn without Windows.
    fn flower() -> Vec<u8> {
        let ellipse = |x: f64, y: f64, rx: f64, ry: f64| (x / rx).powi(2) + (y / ry).powi(2) < 1.;
        let color = |x: f64, y: f64| -> [u8; 3] {
            let (dx, dy) = (x - 300., y - 570.);
            if ellipse(dx, dy, 70., 70.) {
                return [218, 165, 32];
            }
            if ellipse(dx, dy, 111., 111.) {
                return [25, 25, 112];
            }
            // Each pair of petals covers the one before it.
            for i in (1..=12).rev() {
                let (sin, cos) = f64::from(i * 30).to_radians().sin_cos();
                let (u, v) = (dx * cos + dy * sin, dy * cos - dx * sin);
                if ellipse(u, v + 129.5, 38., 87.5) {
                    return [255, 160, 122];
                }
                if ellipse(u, v + 151., 57., 120.) {
                    return [95, 158, 160];
                }
            }
            if x < 200. && y < 300. {
                [255, 69, 0]
            } else {
                [47, 79, 79]
            }
        };
        let small = RgbaImage::from_fn(600, 1200, |x, y| {
            let mut sum = [0_u32; 3];
            for i in 0..16 {
                let at = |n: u32, step: u32| f64::from(n) + (f64::from(step) + 0.5) / 4.;
                for (total, c) in sum.iter_mut().zip(color(at(x, i % 4), at(y, i / 4))) {
                    *total += u32::from(c);
                }
            }
            let [r, g, b] = sum.map(|n| (n / 16) as u8);
            Rgba([r, g, b, 255])
        });
        let filter = image::imageops::FilterType::CatmullRom;
        encoded(
            image::imageops::resize(&small, 1200, 2400, filter),
            ImageFormat::Jpeg,
        )
    }

    #[test]
    fn exact_outlines_hold_every_pixel_of_each_color() {
        let bytes = flower();
        for (limit, removal) in [(4, true), (8, false), (32, false)] {
            let mut params = limited(1200, 2400, limit);
            params.removal = removal.then_some(background::Removal {
                x: 1180,
                y: 20,
                mode: background::Mode::Connected,
                tolerance: 24,
            });
            let mut cache = None;
            let packet = process(&mut cache, bytes.clone(), params.clone()).unwrap();
            for (color, count) in palette(&packet, removal) {
                let options = Outline { color, ..EXACT };
                let traced = outline(&mut cache, bytes.clone(), params.clone(), options).unwrap();
                let traced = read(&traced);
                assert_eq!(traced.ignored, 0);
                assert_eq!(
                    traced.areas.iter().map(|a| a.1).sum::<i64>(),
                    i64::from(count)
                );
            }
        }
    }

    #[test]
    fn tracing_reads_cached_labels_and_refuses_the_earlier_rule() {
        let bytes = encoded(
            RgbaImage::from_fn(2000, 40, |x, _| {
                Rgba(if x % 1000 < 500 {
                    [200, 0, 0, 255]
                } else {
                    [0, 0, 200, 255]
                })
            }),
            ImageFormat::Png,
        );
        let red = [200, 0, 0];
        let mut params = limited(2000, 40, 4);
        params.removal = Some(background::Removal {
            x: 1999,
            y: 0,
            mode: background::Mode::Connected,
            tolerance: 0,
        });
        // Hidden and temporary choices change the picture, not the labels.
        params.hidden_colors = vec![red];
        let mut cache = None;
        process(&mut cache, bytes.clone(), params.clone()).unwrap();
        // Values that only the first run could leave behind. Tracing ignores
        // them, and a rebuilt step would replace them.
        let entry = cache.as_mut().unwrap();
        entry.masked.as_mut().unwrap().count = 12_345;
        entry.separated.as_mut().unwrap().counts[0] = 54_321;
        let state = |cache: &Option<Processed>| {
            let entry = cache.as_ref().unwrap();
            let mask = entry.masked.as_ref().unwrap();
            let planes = entry.separated.as_ref().unwrap();
            (entry.full.as_ptr(), mask.count, planes.counts[0])
        };
        let before = state(&cache);
        assert_eq!((before.1, before.2), (12_345, 54_321));
        let mut run = |params: &Preview, options| {
            let packet = outline(&mut cache, bytes.clone(), params.clone(), options);
            (packet, state(&cache))
        };
        for (min_area_mm2, tolerance_mm, areas) in
            [(0., 0., 2), (200., 0., 2), (200., 3., 2), (200.1, 0.1, 0)]
        {
            let options = Outline {
                color: red,
                min_area_mm2,
                tolerance_mm,
                ..EXACT
            };
            let (packet, after) = run(&params, options);
            let found = read(&packet.unwrap());
            // 500 x 40 px at 0.1 mm. The 1,536 px preview would give less.
            assert_eq!(found.areas, vec![(0, 20_000); areas]);
            assert_eq!(found.ignored as usize, 2 - areas);
            assert_eq!(after, before);
        }
        let options = Outline {
            color: red,
            ..EXACT
        };
        let gone = Outline {
            color: [9; 3],
            ..EXACT
        };
        assert!(run(&params, gone).0.unwrap_err().contains("no longer"));
        params.distinct = false;
        assert!(run(&params, options).0.unwrap_err().contains("earlier"));
        // The refusal leaves the prepared image alone.
        assert_eq!(run(&params, options).1, before);
        params.max_colors = None;
        params.hidden_colors.clear();
        assert!(run(&params, options).0.unwrap_err().contains("Limit"));
    }

    // cargo test trace_after_noise_reduction -- --ignored --nocapture
    #[test]
    #[ignore = "timing only"]
    fn trace_after_noise_reduction_at_the_pixel_limit() {
        let image = image::load_from_memory(&flower()).unwrap();
        let filter = image::imageops::FilterType::Triangle;
        let large = image.resize_exact(2048, 4096, filter).to_rgba8();
        let bytes = encoded(large, ImageFormat::Jpeg);
        let mut params = limited(2048, 4096, 8);
        params.settings.noise = Some(enhance::Noise {
            method: enhance::Method::Bilateral,
            strength: 100,
        });
        let mut cache = None;
        let start = std::time::Instant::now();
        let packet = process(&mut cache, bytes.clone(), params.clone()).unwrap();
        println!("First preview: {:?}", start.elapsed());
        for (color, count) in palette(&packet, false) {
            for (min_area_mm2, tolerance_mm) in [(0., 0.), (1., 0.1)] {
                let options = Outline {
                    color,
                    min_area_mm2,
                    tolerance_mm,
                    pixel_mm: [100. / 2048.; 2],
                };
                let (bytes, params) = (bytes.clone(), params.clone());
                let start = std::time::Instant::now();
                let found = read(&outline(&mut cache, bytes, params, options).unwrap());
                println!(
                    "{color:?} {count} px {min_area_mm2} {tolerance_mm}: {:?}, {} areas, {} points",
                    start.elapsed(),
                    found.areas.len(),
                    found.points
                );
            }
        }
    }
}
