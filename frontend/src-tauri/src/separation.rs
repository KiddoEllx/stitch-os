//! One disjoint label per oriented crop pixel, before any preview resampling.
use crate::quantize;
use image::RgbaImage;

const TRANSPARENT: u8 = u8::MAX;

pub struct Separation {
    pub limit: u8,
    pub colors: Vec<[u8; 3]>,
    pub counts: Vec<u32>,
    labels: Vec<u8>,
}

impl Separation {
    pub fn build(pixels: &mut RgbaImage, limit: u8) -> Result<Self, &'static str> {
        #[cfg(debug_assertions)]
        eprintln!("Quantizing reference crop");
        let colors = quantize::apply(pixels, limit)?;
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
        Ok(Self {
            limit,
            colors,
            counts,
            labels,
        })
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
        let planes = Separation::build(&mut quantized, 2).unwrap();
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
        let planes = Separation::build(&mut empty, 8).unwrap();
        assert!(planes.colors.is_empty() && planes.counts.is_empty());
        planes.render(&mut empty, &[], None).unwrap();
        assert_eq!(empty.get_pixel(0, 0).0, [3, 2, 1, 0]);
    }

    #[test]
    fn exact_color_selection_survives_reordering_and_absent_colors() {
        let mut image = RgbaImage::from_fn(32, 1, |x, _| Rgba([31 - x as u8, 0, 0, 200]));
        let planes = Separation::build(&mut image, 32).unwrap();
        assert_eq!(planes.counts, [1; 32]);
        planes
            .render(&mut image, &[[0; 3], [31, 0, 0], [255; 3]], None)
            .unwrap();
        for (x, _, p) in image.enumerate_pixels() {
            assert_eq!(p[3], if x == 0 || x == 31 { 0 } else { 200 });
        }
    }
}
