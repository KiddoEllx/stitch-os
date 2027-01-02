use crate::{background, enhance, raster, separation::Separation, thin};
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

fn process(
    cache: &mut Option<Processed>,
    bytes: Vec<u8>,
    params: Preview,
) -> Result<Vec<u8>, &'static str> {
    let Preview {
        crop,
        settings,
        removal,
        max_colors,
        hidden_colors,
        solo,
        min_width,
        distinct,
    } = params;
    if (max_colors.is_none() && (!hidden_colors.is_empty() || solo.is_some()))
        || hidden_colors.len() > 32
        || hidden_colors.windows(2).any(|w| w[0] >= w[1])
    {
        return Err("Invalid color separation.");
    }
    if distinct && max_colors.is_none() {
        return Err("Invalid color rule.");
    }
    if max_colors.is_some_and(|n| !(2..=32).contains(&n)) {
        return Err("Invalid color limit.");
    }
    if min_width.is_some_and(|n| max_colors.is_none() || !thin::valid(n)) {
        return Err("Invalid minimum color width.");
    }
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
    let mut response = Vec::with_capacity(17 + 32 * 7 + 8 + entry.preview.len());
    response.extend(entry.preview.width().to_le_bytes());
    response.extend(entry.preview.height().to_le_bytes());
    let small = entry.full.is_empty();
    let original = if small { &entry.preview } else { &entry.full };
    if entry.masked.as_ref().map(|m| m.pick) != removal {
        entry.separated = None;
        entry.masked = None;
        if let Some(pick) = removal {
            let mut pixels = original.clone();
            let (seed, count) = background::remove(&mut pixels, crop, pick)?;
            entry.masked = Some(Masked {
                pick,
                seed,
                count,
                pixels,
            });
        }
    }
    let upstream = if let Some(mask) = &entry.masked {
        response.extend(mask.seed);
        response.extend(mask.count.to_le_bytes());
        &mask.pixels
    } else {
        original
    };
    if entry.separated.as_ref().is_some_and(|s| {
        Some(s.limit) != max_colors || s.min_width != min_width || s.distinct != distinct
    }) {
        entry.separated = None;
    }
    if removal.is_none() && max_colors.is_none() {
        response.extend_from_slice(&entry.preview);
        return Ok(response);
    }
    let mut pixels = upstream.clone();
    if let Some(limit) = max_colors {
        if entry.separated.is_none() {
            entry.separated = Some(Separation::build(&mut pixels, limit, min_width, distinct)?);
        }
        let planes = entry.separated.as_ref().unwrap();
        planes.render(&mut pixels, &hidden_colors, solo)?;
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
    if !small {
        pixels = enhance::render(
            pixels.into(),
            enhance::Crop {
                left: 0,
                top: 0,
                ..crop
            },
            enhance::NEUTRAL,
            Some(raster::PREVIEW_EDGE),
        )?;
    }
    response.extend_from_slice(&pixels);
    Ok(response)
}

#[tauri::command]
pub async fn enhance_reference(request: tauri::ipc::Request<'_>) -> Result<Response, String> {
    let params: Preview = request
        .headers()
        .get("x-enhancement")
        .and_then(|header| serde_json::from_slice(header.as_bytes()).ok())
        .ok_or("Invalid enhancement request.")?;
    params.settings.validate()?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected image bytes.".into());
    };
    if bytes.len() > MAX_FILE {
        return Err(FILE_TOO_LARGE.into());
    }
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut cache = IMPORT.lock().map_err(|_| "Image processing unavailable.")?;
        Ok(Response::new(process(&mut cache, bytes, params)?))
    })
    .await
    .map_err(|_| "Image processing interrupted.")?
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
}
