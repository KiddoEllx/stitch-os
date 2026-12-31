//! Background removal operates on a private copy of the full-resolution RGBA8 crop.
use crate::enhance::Crop;
use image::RgbaImage;

#[derive(Clone, Copy, PartialEq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    Connected,
    All,
}

#[derive(Clone, Copy, PartialEq, serde::Deserialize)]
pub struct Removal {
    pub x: u32,
    pub y: u32,
    pub mode: Mode,
    pub tolerance: u8,
}

pub const TRANSPARENT: &str = "Pick a nontransparent background pixel.";

/// Return the unmasked swatch and source-resolution count. The caller handles
/// suspended picks outside the crop without changing their stored coordinates.
pub fn remove(
    image: &mut RgbaImage,
    crop: Crop,
    pick: Removal,
) -> Result<([u8; 4], u32), &'static str> {
    #[cfg(debug_assertions)]
    eprintln!("Masking reference crop");
    let invalid = "Background point outside the crop.";
    let x = pick.x.checked_sub(crop.left).ok_or(invalid)?;
    let y = pick.y.checked_sub(crop.top).ok_or(invalid)?;
    let seed = image.get_pixel_checked(x, y).ok_or(invalid)?.0;
    if seed[3] == 0 {
        return Err(TRANSPARENT);
    }
    let width = image.width() as usize;
    let pixels = image.as_mut().as_chunks_mut::<4>().0;
    let mut count = 0;
    let mut clear = |p: &mut [u8; 4]| {
        if p[3] == 0 || (0..3).any(|c| p[c].abs_diff(seed[c]) > pick.tolerance) {
            return false;
        }
        p[3] = 0;
        count += 1;
        true
    };
    match pick.mode {
        Mode::All => {
            for pixel in pixels {
                clear(pixel);
            }
        }
        Mode::Connected => {
            // Mark on enqueue. Zero alpha blocks revisits, so at most one u32
            // per crop pixel can ever be queued, even for an all-white image.
            let start = y as usize * width + x as usize;
            clear(&mut pixels[start]);
            let mut stack = vec![start as u32];
            while let Some(index) = stack.pop() {
                let i = index as usize;
                let len = pixels.len();
                let mut visit = |j: usize| {
                    if clear(&mut pixels[j]) {
                        stack.push(j as u32);
                    }
                };
                if !i.is_multiple_of(width) {
                    visit(i - 1);
                }
                if !(i + 1).is_multiple_of(width) {
                    visit(i + 1);
                }
                if i >= width {
                    visit(i - width);
                }
                if i + width < len {
                    visit(i + width);
                }
            }
        }
    }
    Ok((seed, count))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    const CROP: Crop = Crop {
        left: 3,
        top: 5,
        width: 9,
        height: 9,
    };
    const PICK: Removal = Removal {
        x: 3,
        y: 5,
        mode: Mode::Connected,
        tolerance: 0,
    };

    #[test]
    fn enclosing_outline_and_diagonal_gap() {
        let ring = RgbaImage::from_fn(9, 9, |x, y| {
            if x.abs_diff(4).max(y.abs_diff(4)) == 2 {
                Rgba([0, 0, 0, 255])
            } else {
                Rgba([255; 4])
            }
        });
        for (mode, expected) in [(Mode::Connected, 56), (Mode::All, 65)] {
            let mut out = ring.clone();
            assert_eq!(
                remove(&mut out, CROP, Removal { mode, ..PICK }),
                Ok(([255; 4], expected))
            );
            assert_eq!(out.pixels().filter(|p| p.0 == [0, 0, 0, 255]).count(), 16);
            assert_eq!(
                out.pixels().filter(|p| p[3] == 0).count(),
                expected as usize
            );
        }
        let mut gap = ring;
        gap.put_pixel(2, 2, Rgba([255; 4]));
        assert_eq!(remove(&mut gap, CROP, PICK).unwrap().1, 57);
        assert_eq!(gap.get_pixel(3, 3).0, [255; 4]);
    }

    #[test]
    fn inclusive_seed_distance_alpha_barrier_and_no_row_wrap() {
        let mut image = RgbaImage::from_raw(
            3,
            2,
            vec![
                100, 90, 80, 47, 110, 80, 90, 1, 111, 90, 80, 255, 100, 90, 80, 0, 90, 101, 80,
                127, 100, 90, 80, 255,
            ],
        )
        .unwrap();
        let crop = Crop {
            width: 3,
            height: 2,
            ..CROP
        };
        assert_eq!(
            remove(&mut image, crop, Removal { y: 6, ..PICK }),
            Err(TRANSPARENT)
        );
        assert!(remove(&mut image, crop, Removal { x: 2, ..PICK }).is_err());
        assert_eq!(
            remove(
                &mut image,
                crop,
                Removal {
                    tolerance: 10,
                    ..PICK
                }
            ),
            Ok(([100, 90, 80, 47], 2))
        );
        assert_eq!(
            image.as_raw(),
            &[
                100, 90, 80, 0, 110, 80, 90, 0, 111, 90, 80, 255, 100, 90, 80, 0, 90, 101, 80, 127,
                100, 90, 80, 255
            ]
        );
        let mut blocked = RgbaImage::from_pixel(3, 2, Rgba([255; 4]));
        for (x, y) in [(0, 0), (1, 0), (1, 1), (2, 1)] {
            blocked.get_pixel_mut(x, y)[3] = 0;
        }
        assert_eq!(
            remove(
                &mut blocked,
                crop,
                Removal {
                    x: 5,
                    tolerance: 255,
                    ..PICK
                }
            )
            .unwrap()
            .1,
            1
        );
        assert_eq!(blocked.get_pixel(0, 1)[3], 255);
    }
}
