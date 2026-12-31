//! Offline enhancement of an already oriented raster. Coordinates and the
//! sharpening kernel are in source pixels, independent of the display camera.
use image::{DynamicImage, RgbaImage};

#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Method {
    Bilateral,
    Median,
}

#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize)]
pub struct Noise {
    pub method: Method,
    pub strength: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize)]
pub struct Settings {
    pub noise: Option<Noise>,
    pub brightness: f64,
    pub contrast: f64,
    pub saturation: f64,
    pub gamma: f64,
    pub sharpness: f64,
}

pub const NEUTRAL: Settings = Settings {
    noise: None,
    brightness: 0.,
    contrast: 1.,
    saturation: 1.,
    gamma: 1.,
    sharpness: 0.,
};

impl Settings {
    pub fn validate(self) -> Result<(), &'static str> {
        if !(-1.0..=1.).contains(&self.brightness)
            || !(0.0..=2.).contains(&self.contrast)
            || !(0.0..=2.).contains(&self.saturation)
            || !(0.25..=4.).contains(&self.gamma)
            || !(0.0..=2.).contains(&self.sharpness)
            || self.noise.is_some_and(|n| n.strength > 100)
        {
            return Err("Invalid reference enhancement settings.");
        }
        Ok(())
    }

    fn tone(self, mut p: Pixel) -> Pixel {
        if p[3] == 0. {
            return p;
        }
        for c in &mut p[..3] {
            *c = (*c + self.brightness - 0.5) * self.contrast + 0.5;
        }
        let gray = p[0] * 0.2126 + p[1] * 0.7152 + p[2] * 0.0722;
        for c in &mut p[..3] {
            *c = (gray + self.saturation * (*c - gray)).clamp(0., 1.);
            if self.gamma != 1. {
                *c = c.powf(1. / self.gamma);
            }
        }
        p
    }
}

#[derive(Clone, Copy, PartialEq, serde::Deserialize)]
pub struct Crop {
    pub left: u32,
    pub top: u32,
    pub width: u32,
    pub height: u32,
}

type Pixel = [f64; 4];
type Rows = [Vec<Pixel>; 3];

// Both filters use a clipped 3 × 3 window of oriented source pixels.
// Bilateral sigmas: 1 pixel spatially, 25/255 RMS across sRGB channels.
// One joint range weight keeps all three channels on the same edge.
fn denoise(rows: &Rows, x: usize, noise: Noise) -> Pixel {
    let mut center = rows[1][x];
    if center[3] == 0. {
        return center;
    }
    let mut samples = [[0.; 4]; 9];
    let mut count = 0;
    let mut sum = [0.; 3];
    let mut weight = 0.;
    let left = x.saturating_sub(1);
    for (y, row) in rows.iter().enumerate() {
        if row.is_empty() {
            continue;
        }
        for (i, p) in row[left..(x + 2).min(row.len())].iter().enumerate() {
            if p[3] == 0. {
                continue;
            }
            match noise.method {
                Method::Bilateral => {
                    let r = p[0] - center[0];
                    let g = p[1] - center[1];
                    let b = p[2] - center[2];
                    let color = (r * r + g * g + b * b) * (255. * 255. / (3. * 25. * 25.));
                    let distance = (y.abs_diff(1) + (left + i).abs_diff(x)) as f64;
                    let w = p[3] * (-0.5 * (distance + color)).exp();
                    weight += w;
                    sum[0] += w * p[0];
                    sum[1] += w * p[1];
                    sum[2] += w * p[2];
                }
                Method::Median => {
                    samples[count] = *p;
                    // Integer coverage makes half-weight ties exact for 8/16-bit sources.
                    samples[count][3] = (p[3] * 65535.).round();
                    weight += samples[count][3];
                    count += 1;
                }
            }
        }
    }
    let strength = f64::from(noise.strength) / 100.;
    for c in 0..3 {
        let filtered = match noise.method {
            Method::Bilateral => sum[c] / weight,
            Method::Median => {
                // Alpha-weighted median prevents nearly invisible fringe colors
                // from outvoting a solid pixel. Average the two middle values on ties.
                let window = &mut samples[..count];
                window.sort_unstable_by(|a, b| a[c].total_cmp(&b[c]));
                let mut remaining = weight / 2.;
                let mut i = 0;
                while remaining > window[i][3] {
                    remaining -= window[i][3];
                    i += 1;
                }
                if remaining == window[i][3] {
                    (window[i][c] + window[i + 1][c]) / 2.
                } else {
                    window[i][c]
                }
            }
        };
        center[c] += (filtered - center[c]) * strength;
    }
    center
}

// A 3 x 3 box including the center. Clip at the four crop edges and
// renormalize by the sum of alpha; invisible RGB cannot tint a neighbor.
fn sharpen(rows: &[Vec<Pixel>; 3], x: usize, amount: f64) -> Pixel {
    let mut pixel = rows[1][x];
    if amount == 0. || pixel[3] == 0. {
        return pixel;
    }
    let mut sum = [0.; 4];
    for row in rows {
        if row.is_empty() {
            continue;
        }
        for p in &row[x.saturating_sub(1)..(x + 2).min(row.len())] {
            sum[0] += p[0] * p[3];
            sum[1] += p[1] * p[3];
            sum[2] += p[2] * p[3];
            sum[3] += p[3];
        }
    }
    for i in 0..3 {
        pixel[i] = (pixel[i] + amount * (pixel[i] - sum[i] / sum[3])).clamp(0., 1.);
    }
    pixel
}

// Separate rolling windows keep both kernels local, with no intermediate
// quantization or full-frame scratch image.
fn process<T: Copy + Into<f64>>(
    source: &[T],
    stride: usize,
    max: f64,
    crop: Crop,
    s: Settings,
    mut emit: impl FnMut(usize, &[Pixel]),
) {
    let width = crop.width as usize;
    let tone = Settings { noise: None, ..s } != NEUTRAL;
    let mut rows: Rows = std::array::from_fn(|_| Vec::with_capacity(width));
    let mut raw: Rows = Default::default();
    let read = |y: usize, row: &mut Vec<Pixel>| {
        row.clear();
        if y < crop.height as usize {
            let start = ((crop.top as usize + y) * stride + crop.left as usize) * 4;
            row.extend(
                source[start..start + width * 4]
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .map(|p| p.map(|v| v.into() / max)),
            );
        }
    };
    if s.noise.is_some() {
        #[cfg(debug_assertions)]
        eprintln!("Denoising reference crop");
        read(0, &mut raw[2]);
    }
    let mut out = vec![[0.; 4]; width];
    for y in 0..=crop.height as usize {
        rows.rotate_left(1);
        rows[2].clear();
        if y < crop.height as usize {
            if let Some(noise) = s.noise {
                raw.rotate_left(1);
                read(y + 1, &mut raw[2]);
                rows[2].extend((0..width).map(|x| denoise(&raw, x, noise)));
            } else {
                read(y, &mut rows[2]);
            }
            if tone {
                for p in &mut rows[2] {
                    *p = s.tone(*p);
                }
            }
        }
        if y == 0 {
            continue;
        }
        if s.sharpness == 0. {
            emit(y - 1, &rows[1]);
        } else {
            for (x, p) in out.iter_mut().enumerate() {
                *p = sharpen(&rows, x, s.sharpness);
            }
            emit(y - 1, &out);
        }
    }
}

fn write_pixel(bytes: &mut [u8], p: Pixel) {
    for i in 0..4 {
        bytes[i] = (p[i].clamp(0., 1.) * 255.).round() as u8;
    }
}

/// `edge=None` emits the full crop. A smaller output integrates pixel area
/// in premultiplied color, rounding only once when writing final RGBA8.
pub fn render(
    image: DynamicImage,
    crop: Crop,
    s: Settings,
    edge: Option<u32>,
) -> Result<RgbaImage, &'static str> {
    render_with_capture(image, crop, s, edge, None)
}

// Capture RGBA8 for later masking while the ordinary preview still integrates
// unrounded color. A full-size preview already contains the needed pixels.
pub fn render_with_capture(
    image: DynamicImage,
    crop: Crop,
    mut s: Settings,
    edge: Option<u32>,
    capture: Option<&mut RgbaImage>,
) -> Result<RgbaImage, &'static str> {
    s.validate()?;
    s.noise = s.noise.filter(|n| n.strength != 0);
    let (w, h) = (crop.width, crop.height);
    if w == 0
        || h == 0
        || crop.left.checked_add(w).is_none_or(|x| x > image.width())
        || crop.top.checked_add(h).is_none_or(|y| y > image.height())
    {
        return Err("Invalid reference crop.");
    }
    let longest = w.max(h);
    let limit = edge.unwrap_or(longest).min(longest).max(1);
    let scale = |n: u32| ((n * limit + longest / 2) / longest).max(1);
    let (ow, oh) = (scale(w), scale(h));
    let mut full = capture.filter(|_| limit < longest);
    if let Some(slot) = &mut full {
        **slot = RgbaImage::new(w, h);
    }
    if s == NEUTRAL && limit == longest {
        return Ok(image.crop_imm(crop.left, crop.top, w, h).into_rgba8());
    }
    let mut result = RgbaImage::new(ow, oh);
    let bytes = result.as_mut();
    let mut sums = vec![[0.; 4]; ow as usize];
    let emit = |y: usize, row: &[Pixel]| {
        if limit == longest {
            for (x, &p) in row.iter().enumerate() {
                write_pixel(&mut bytes[(y * w as usize + x) * 4..], p);
            }
            return;
        }
        // Integer overlap units: a source pixel spans ow x oh units, and
        // an output pixel spans w x h. Each axis touches at most two bins.
        if let Some(buffer) = &mut full {
            for (x, &p) in row.iter().enumerate() {
                write_pixel(&mut buffer.as_mut()[(y * w as usize + x) * 4..], p);
            }
        }
        let top = y as u32 * oh;
        for j in top / h..=(top + oh - 1) / h {
            let dy = (top + oh).min((j + 1) * h) - top.max(j * h);
            for (x, p) in row.iter().enumerate() {
                let left = x as u32 * ow;
                for i in left / w..=(left + ow - 1) / w {
                    let dx = (left + ow).min((i + 1) * w) - left.max(i * w);
                    let a = p[3] * f64::from(dx * dy);
                    let sum = &mut sums[i as usize];
                    sum[0] += a * p[0];
                    sum[1] += a * p[1];
                    sum[2] += a * p[2];
                    sum[3] += a;
                }
            }
            if top + oh >= (j + 1) * h {
                for (x, sum) in sums.iter_mut().enumerate() {
                    let a = sum[3];
                    if a > 0. {
                        write_pixel(
                            &mut bytes[(j as usize * ow as usize + x) * 4..],
                            [sum[0] / a, sum[1] / a, sum[2] / a, a / f64::from(w * h)],
                        );
                    }
                    *sum = [0.; 4];
                }
            }
        }
    };
    let stride = image.width() as usize;
    if image.color().bits_per_pixel() / u16::from(image.color().channel_count()) == 16 {
        process(image.into_rgba16().as_raw(), stride, 65535., crop, s, emit);
    } else {
        process(image.into_rgba8().as_raw(), stride, 255., crop, s, emit);
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn run(data: &[u8], s: Settings) -> Vec<u8> {
        let width = data.len() as u32 / 4;
        let src = RgbaImage::from_raw(width, 1, data.to_vec()).unwrap();
        render(
            src.into(),
            Crop {
                left: 0,
                top: 0,
                width,
                height: 1,
            },
            s,
            None,
        )
        .unwrap()
        .into_raw()
    }
    #[test]
    fn speck_blend_order_crop_and_bypass() {
        let image = RgbaImage::from_fn(5, 5, |x, y| {
            let gray = if (x, y) == (2, 2) {
                255
            } else if (1..4).contains(&x) && (1..4).contains(&y) {
                128
            } else {
                110
            };
            image::Rgba([gray, gray, gray, 255])
        });
        let crop = Crop {
            left: 1,
            top: 1,
            width: 3,
            height: 3,
        };
        let render_crop = |s| render(image.clone().into(), crop, s, None).unwrap();
        let median = Settings {
            noise: Some(Noise {
                method: Method::Median,
                strength: 100,
            }),
            ..NEUTRAL
        };
        assert_eq!(
            render_crop(median).into_raw(),
            [128, 128, 128, 255].repeat(9)
        );
        let half = Settings {
            noise: Some(Noise {
                method: Method::Median,
                strength: 50,
            }),
            gamma: 2.,
            ..NEUTRAL
        };
        assert_eq!(render_crop(half).get_pixel(1, 1)[0], 221);
        let sharp = Settings {
            sharpness: 1.2,
            gamma: 1.5,
            ..NEUTRAL
        };
        for method in [Method::Median, Method::Bilateral] {
            assert_eq!(
                render_crop(Settings {
                    noise: Some(Noise {
                        method,
                        strength: 0
                    }),
                    ..sharp
                }),
                render_crop(sharp)
            );
            let s = Settings {
                noise: Some(Noise {
                    method,
                    strength: 100,
                }),
                ..sharp
            };
            let isolated = render_crop(NEUTRAL);
            assert_eq!(
                render_crop(s),
                render(
                    isolated.into(),
                    Crop {
                        left: 0,
                        top: 0,
                        ..crop
                    },
                    s,
                    None
                )
                .unwrap()
            );
            let edge = [255, 0, 0, 0, 10, 20, 30, 128, 10, 20, 30, 255, 255, 0, 0, 0];
            assert_eq!(
                run(
                    &edge,
                    Settings {
                        noise: s.noise,
                        ..NEUTRAL
                    }
                ),
                edge
            );
            assert!(Settings {
                noise: Some(Noise {
                    method,
                    strength: 101
                }),
                ..NEUTRAL
            }
            .validate()
            .is_err());
        }
    }

    #[test]
    fn bilateral_reduces_seeded_grain_and_keeps_a_one_pixel_line() {
        let crop = Crop {
            left: 0,
            top: 0,
            width: 128,
            height: 128,
        };
        let s = Settings {
            noise: Some(Noise {
                method: Method::Bilateral,
                strength: 100,
            }),
            ..NEUTRAL
        };
        let filter = |image: RgbaImage| render(image.into(), crop, s, None).unwrap();
        let mut seed = 35_u32;
        let patch = RgbaImage::from_fn(128, 128, |_, _| {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let v = 112 + (seed >> 16) % 33;
            image::Rgba([v as u8, v as u8, v as u8, 255])
        });
        let deviation = |image: &RgbaImage| {
            let n = f64::from(crop.width * crop.height);
            let values = image.pixels().map(|p| f64::from(p[0]));
            let mean = values.clone().sum::<f64>() / n;
            (values.map(|v| (v - mean).powi(2)).sum::<f64>() / n).sqrt()
        };
        let before = deviation(&patch);
        let after = deviation(&filter(patch));
        let line = filter(RgbaImage::from_fn(128, 128, |x, _| {
            image::Rgba(if x == 64 { [0, 0, 0, 255] } else { [255; 4] })
        }));
        let contrast = (0..128)
            .map(|y| {
                let p = |x| line.get_pixel(x, y)[0];
                f64::from(p(63).min(p(65))) - f64::from(p(64))
            })
            .fold(255., f64::min)
            / 255.;
        println!("gray sigma {before:.4} -> {after:.4}, minimum contrast {contrast:.4}");
        assert!(after < before);
        assert!(contrast >= 0.9);
    }

    #[test]
    fn tone_order_neutral_gamma_and_gray() {
        let source = [64, 64, 64, 211, 230, 12, 45, 0];
        assert_eq!(run(&source, NEUTRAL), source);
        assert_eq!(
            run(
                &source,
                Settings {
                    gamma: 2.,
                    ..NEUTRAL
                }
            ),
            [128, 128, 128, 211, 230, 12, 45, 0]
        );
        assert_eq!(
            run(
                &[255, 0, 0, 255],
                Settings {
                    saturation: 0.,
                    ..NEUTRAL
                }
            ),
            [54, 54, 54, 255]
        );
        // Add then contrast, with no clipping before taking weighted gray.
        let s = Settings {
            brightness: 0.25,
            contrast: 2.,
            saturation: 0.,
            gamma: 2.,
            sharpness: 0.,
            noise: None,
        };
        assert_eq!(run(&[255, 0, 0, 170], s), [166, 166, 166, 170]);
    }
    #[test]
    fn sharpening_is_local_and_alpha_weighted() {
        let s = Settings {
            sharpness: 2.,
            ..NEUTRAL
        };
        let logo = [
            255, 0, 0, 0, 11, 29, 181, 128, 11, 29, 181, 255, 0, 255, 0, 0,
        ];
        assert_eq!(run(&logo, s), logo);
        assert_eq!(
            run(&[80, 80, 80, 255, 120, 120, 120, 85], s),
            [60, 60, 60, 255, 180, 180, 180, 85]
        );
        let image = RgbaImage::from_raw(2, 2, logo.to_vec()).unwrap();
        let crop = Crop {
            left: 0,
            top: 0,
            width: 2,
            height: 2,
        };
        assert_eq!(
            render(image.into(), crop, s, Some(1)).unwrap().into_raw(),
            [11, 29, 181, 96]
        );
        let image = RgbaImage::from_fn(5, 5, |x, y| {
            image::Rgba(if (1..4).contains(&x) && (1..4).contains(&y) {
                [90, 90, 90, 255]
            } else {
                [255; 4]
            })
        });
        let crop = Crop {
            left: 1,
            top: 1,
            width: 3,
            height: 3,
        };
        assert_eq!(
            render(image.into(), crop, s, None).unwrap().into_raw(),
            [90, 90, 90, 255].repeat(9)
        );
    }
    #[test]
    fn high_depth_and_fractional_preview_round_only_at_output() {
        let source = image::ImageBuffer::from_pixel(1, 1, image::Rgba([128_u16, 128, 128, 65535]));
        let crop = Crop {
            left: 0,
            top: 0,
            width: 1,
            height: 1,
        };
        let gamma = Settings {
            gamma: 2.,
            ..NEUTRAL
        };
        // 128/65535 would become zero if converted to RGBA8 before gamma.
        assert_eq!(
            render(DynamicImage::ImageRgba16(source), crop, gamma, None)
                .unwrap()
                .into_raw(),
            [11, 11, 11, 255]
        );
        let source = RgbaImage::from_fn(3, 1, |x, _| {
            image::Rgba([if x == 1 { 255 } else { 0 }, 0, 0, 255])
        });
        let crop = Crop { width: 3, ..crop };
        let reduced = render(source.into(), crop, gamma, Some(2)).unwrap();
        assert_eq!(reduced.into_raw(), [85, 0, 0, 255, 85, 0, 0, 255]);
    }

    #[test]
    fn rejects_invalid_settings_and_crop() {
        for s in [
            Settings {
                brightness: f64::NAN,
                ..NEUTRAL
            },
            Settings {
                contrast: -0.1,
                ..NEUTRAL
            },
            Settings {
                saturation: 2.01,
                ..NEUTRAL
            },
            Settings {
                gamma: 0.,
                ..NEUTRAL
            },
            Settings {
                sharpness: f64::INFINITY,
                ..NEUTRAL
            },
        ] {
            assert!(s.validate().is_err());
        }
        assert!(render(
            DynamicImage::new_rgba8(1, 1),
            Crop {
                left: u32::MAX,
                top: 0,
                width: 1,
                height: 1
            },
            NEUTRAL,
            None
        )
        .is_err());
    }
}
