//! One disjoint label per oriented crop pixel, before any preview resampling.
use crate::{
    quantize,
    thin::{self, Cleaned},
    trace::{self, Traced},
};
use image::RgbaImage;

pub const TRANSPARENT: u8 = u8::MAX;
/// The faintest alpha that a trace keeps. A soft edge covers its pixels partly,
/// so this puts the boundary where the shape covers half of a pixel.
const SOLID: u8 = 128;
/// Any other solid color in a trace. A palette has at most 32 colors.
const OTHER: u8 = TRANSPARENT - 1;

pub struct Separation {
    pub limit: u8,
    pub distinct: bool,
    pub min_width: Option<u8>,
    pub cleaned: Option<Cleaned>,
    pub colors: Vec<[u8; 3]>,
    pub counts: Vec<u32>,
    labels: Vec<u8>,
}

impl Separation {
    pub fn build(
        pixels: &mut RgbaImage,
        limit: u8,
        min_width: Option<u8>,
        distinct: bool,
    ) -> Result<Self, &'static str> {
        #[cfg(debug_assertions)]
        eprintln!("Quantizing reference crop");
        let mut colors = quantize::apply(pixels, limit, distinct)?;
        let mut counts = vec![0; colors.len()];
        let mut labels = Vec::with_capacity(pixels.len() / 4);
        for &[r, g, b, a] in pixels.as_raw().as_chunks::<4>().0 {
            if a == 0 {
                labels.push(TRANSPARENT);
            } else {
                let i = colors
                    .binary_search(&[r, g, b])
                    .map_err(|_| "Missing quantized color.")?;
                counts[i] += 1;
                labels.push(i as u8);
            }
        }
        let cleaned = min_width.map(|size| {
            let cleaned = thin::clean(&mut labels, pixels.width() as usize, size);
            // Recount, then drop colors that lost every pixel. Palette order stays.
            counts.fill(0);
            for &label in labels.iter().filter(|&&n| n != TRANSPARENT) {
                counts[label as usize] += 1;
            }
            let mut index = [TRANSPARENT; 256];
            let used = (0..counts.len()).filter(|&i| counts[i] > 0);
            for (new, old) in used.enumerate() {
                index[old] = new as u8;
            }
            for label in &mut labels {
                *label = index[*label as usize];
            }
            let mut keep = counts.iter().map(|&n| n > 0);
            colors.retain(|_| keep.next().unwrap());
            counts.retain(|&n| n > 0);
            cleaned
        });
        Ok(Self {
            limit,
            distinct,
            min_width,
            cleaned,
            colors,
            counts,
            labels,
        })
    }

    /// Outline one color from the labels, never from a rendered preview. Pixels
    /// that are less than half opaque are left out and counted. `pixels` is the
    /// upstream crop, whose alpha no later step changes.
    pub fn trace(
        &self,
        pixels: &RgbaImage,
        color: [u8; 3],
        options: trace::Options,
    ) -> Result<(Traced, u32), &'static str> {
        if self.labels.len() != pixels.len() / 4 {
            return Err("Invalid color separation.");
        }
        let color = self
            .colors
            .binary_search(&color)
            .map_err(|_| "The image no longer has this color. Choose another one.")?;
        let color = color as u8;
        let mut faint = 0;
        let mut solid = false;
        let labels: Vec<_> = self
            .labels
            .iter()
            .zip(pixels.as_raw().as_chunks::<4>().0)
            .map(|(&label, pixel)| {
                if pixel[3] < SOLID {
                    faint += u32::from(label == color);
                    return TRANSPARENT;
                }
                if label != color {
                    return OTHER;
                }
                solid = true;
                label
            })
            .collect();
        if !solid {
            return Err("Every pixel of this color is less than half opaque. Use an image with a more opaque shape.");
        }
        let traced = trace::trace(&labels, pixels.width() as usize, color, options)?;
        Ok((traced, faint))
    }

    // Reuse the upstream crop's original alpha and invisible RGB on each pass.
    pub fn render(
        &self,
        pixels: &mut RgbaImage,
        hidden: &[[u8; 3]],
        solo: Option<[u8; 3]>,
    ) -> Result<(), &'static str> {
        if self.labels.len() != pixels.len() / 4
            || solo.is_some_and(|rgb| !self.colors.contains(&rgb))
        {
            return Err("Invalid color separation.");
        }
        let visible: Vec<_> = self
            .colors
            .iter()
            .map(|rgb| match solo {
                Some(selected) => selected == *rgb,
                None => !hidden.contains(rgb),
            })
            .collect();
        for (p, &label) in pixels
            .as_mut()
            .as_chunks_mut::<4>()
            .0
            .iter_mut()
            .zip(&self.labels)
        {
            if label == TRANSPARENT {
                continue;
            }
            let i = label as usize;
            p[..3].copy_from_slice(&self.colors[i]);
            if !visible[i] {
                p[3] = 0;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn solos_partition_visible_pixels_and_restore_exact_alpha() {
        let original = RgbaImage::from_raw(
            5,
            1,
            vec![
                2, 2, 2, 127, 0, 0, 0, 255, 252, 252, 252, 255, 254, 254, 254, 1, 99, 82, 12, 0,
            ],
        )
        .unwrap();
        let mut quantized = original.clone();
        let planes = Separation::build(&mut quantized, 2, None, false).unwrap();
        assert_eq!(planes.counts, [2, 2]);
        let mut combined = original.clone();
        for (i, &rgb) in planes.colors.iter().enumerate() {
            let mut solo = original.clone();
            planes.render(&mut solo, &planes.colors, Some(rgb)).unwrap();
            for (x, _, p) in solo.enumerate_pixels() {
                if x == 4 {
                    assert_eq!(p, original.get_pixel(x, 0));
                } else if x / 2 == i as u32 {
                    assert_eq!(p, quantized.get_pixel(x, 0));
                    combined.put_pixel(x, 0, *p);
                } else {
                    assert_eq!(p[3], 0);
                }
            }
        }
        assert_eq!(combined, quantized);
        let mut all = original.clone();
        planes.render(&mut all, &[], None).unwrap();
        assert_eq!(all, quantized);
        planes.render(&mut all, &planes.colors, None).unwrap();
        assert!(all.pixels().all(|p| p[3] == 0));
        assert!(planes.render(&mut all, &[], Some([123; 3])).is_err());
        let mut empty = RgbaImage::from_pixel(2, 2, Rgba([3, 2, 1, 0]));
        let planes = Separation::build(&mut empty, 8, None, false).unwrap();
        assert!(planes.colors.is_empty() && planes.counts.is_empty());
        planes.render(&mut empty, &[], None).unwrap();
        assert_eq!(empty.get_pixel(0, 0).0, [3, 2, 1, 0]);
    }

    #[test]
    fn exact_color_selection_survives_reordering_and_absent_colors() {
        let mut image = RgbaImage::from_fn(32, 1, |x, _| Rgba([31 - x as u8, 0, 0, 200]));
        let planes = Separation::build(&mut image, 32, None, false).unwrap();
        assert_eq!(planes.counts, [1; 32]);
        planes
            .render(&mut image, &[[0; 3], [31, 0, 0], [255; 3]], None)
            .unwrap();
        for (x, _, p) in image.enumerate_pixels() {
            assert_eq!(p[3], if x == 0 || x == 31 { 0 } else { 200 });
        }
    }

    #[test]
    fn cleanup_drops_empty_colors_and_keeps_alpha_and_hidden_rgb() {
        // A one-pixel line of the middle color between two areas, with partial
        // alpha on the line and one fully transparent pixel inside an area.
        let original = RgbaImage::from_fn(8, 4, |x, y| match (x, y) {
            (0, 0) => Rgba([9, 8, 7, 0]),
            (4, _) => Rgba([50, 0, 0, 40 + y as u8]),
            (0..4, _) => Rgba([10, 0, 0, 255]),
            _ => Rgba([90, 0, 0, 200]),
        });
        let off = Separation::build(&mut original.clone(), 8, None, false).unwrap();
        assert_eq!(off.counts, [15, 4, 12]);
        assert!(off.cleaned.is_none());
        let on = Separation::build(&mut original.clone(), 8, Some(3), false).unwrap();
        assert_eq!(on.colors, [[10, 0, 0], [90, 0, 0]]);
        assert_eq!(on.counts, [19, 12]);
        let cleaned = Cleaned {
            changed: 4,
            left: 0,
        };
        assert_eq!(on.cleaned, Some(cleaned));
        let mut out = original.clone();
        on.render(&mut out, &[], None).unwrap();
        for (x, y, p) in out.enumerate_pixels() {
            let before = original.get_pixel(x, y);
            assert_eq!(p[3], before[3]);
            if x == 4 {
                assert_eq!(p[0], 10);
            } else {
                assert_eq!(p, before);
            }
        }
        // Hiding the area also hides the former line.
        on.render(&mut out, &[[10, 0, 0]], None).unwrap();
        assert!(out
            .enumerate_pixels()
            .all(|(x, _, p)| (p[3] == 0) == (x < 5)));
    }

    #[test]
    fn tracing_leaves_out_pixels_below_half_opacity() {
        // Two solid squares of one color, joined by a faint bridge, and a
        // second color that is faint everywhere.
        let image = |bridge, other| {
            RgbaImage::from_fn(9, 5, |x, y| match (x, y) {
                (1..=3 | 5..=7, 1..=3) => Rgba([10, 0, 0, 255]),
                (4, 2) => Rgba([10, 0, 0, bridge]),
                (_, 4) => Rgba([90, 0, 0, other]),
                _ => Rgba([0; 4]),
            })
        };
        let options = trace::Options {
            min_area_mm2: 0.,
            tolerance_mm: 0.,
            scale: [1.; 2],
        };
        let run = |image: RgbaImage, color, options| {
            let planes = Separation::build(&mut image.clone(), 4, None, true).unwrap();
            // Color Separation still counts every visible pixel.
            assert_eq!(planes.counts, [19, 9]);
            let traced = planes.trace(&image, [color, 0, 0], options);
            traced.map(|(t, faint)| (t.areas.len(), t.ignored, faint))
        };
        assert_eq!(run(image(128, 1), 10, options), Ok((1, 0, 0)));
        assert_eq!(run(image(127, 1), 10, options), Ok((2, 0, 1)));
        assert_eq!(run(image(1, 1), 10, options), Ok((2, 0, 1)));
        // Left-out pixels do not help an area to reach the smallest area.
        let min_area_mm2 = 19.;
        let large = trace::Options {
            min_area_mm2,
            ..options
        };
        assert_eq!(run(image(128, 1), 10, large), Ok((1, 0, 0)));
        assert_eq!(run(image(127, 1), 10, large), Ok((0, 2, 1)));
        assert_eq!(run(image(0x80, 128), 90, options), Ok((1, 0, 0)));
        let faint = run(image(255, 127), 90, options).unwrap_err();
        assert!(faint.contains("less than half opaque"));
        let planes = Separation::build(&mut image(255, 255), 4, None, true).unwrap();
        let other = RgbaImage::new(9, 4);
        assert!(planes.trace(&other, [10, 0, 0], options).is_err());
    }

    // cargo test cleanup_at_the_pixel_limit -- --ignored --nocapture
    #[test]
    #[ignore = "timing only"]
    fn cleanup_at_the_pixel_limit() {
        // Wide areas crossed by thin grid lines, and per-pixel noise as the worst case.
        for (name, noise) in [("grid", false), ("noise", true)] {
            let mut seed = 39_u32;
            let image = RgbaImage::from_fn(2048, 4096, |x, y| {
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let c = if noise {
                    (seed >> 16) % 32
                } else if x % 64 == 0 || y % 64 == 0 {
                    0
                } else {
                    1 + (x / 64 + y / 64) % 31
                };
                Rgba([(c * 8) as u8, 0, 0, 255])
            });
            for size in [None, Some(3), Some(5), Some(7)] {
                let mut pixels = image.clone();
                let start = std::time::Instant::now();
                let planes = Separation::build(&mut pixels, 32, size, false).unwrap();
                println!(
                    "{name} {size:?}: {:?}, {:?}",
                    start.elapsed(),
                    planes.cleaned
                );
            }
        }
    }
}
