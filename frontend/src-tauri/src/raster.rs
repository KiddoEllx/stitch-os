//! Offline, single-frame decoding. No window, filesystem or project state.
use image::{
    codecs::{jpeg::JpegDecoder, png::PngDecoder},
    DynamicImage, ImageDecoder, ImageFormat, Limits, RgbaImage,
};
use std::io::Cursor;

pub const MAX_FILE: usize = 8 * 1024 * 1024;
pub const FILE_TOO_LARGE: &str = "Choose an image of 8 MiB or less.";
const MAX_EDGE: u32 = 8192;
const MAX_PIXELS: u64 = 8_388_608;
pub const PREVIEW_EDGE: u32 = 1536;
const CORRUPT: &str = "Cannot decode the image. Check for damage or re-export as PNG or JPEG.";
const DIMENSIONS: &str = "Resize the image to at most 8,388,608 pixels and 8,192 px per side.";

fn check_size(width: u32, height: u32) -> Result<(), &'static str> {
    if width == 0 || height == 0 {
        return Err(CORRUPT);
    }
    if width.max(height) > MAX_EDGE || u64::from(width) * u64::from(height) > MAX_PIXELS {
        return Err(DIMENSIONS);
    }
    Ok(())
}

fn oriented(mut decoder: impl ImageDecoder) -> Result<DynamicImage, &'static str> {
    let (w, h) = decoder.dimensions();
    check_size(w, h)?;
    let orientation = decoder.orientation().map_err(|_| CORRUPT)?;
    let mut pixels = DynamicImage::from_decoder(decoder).map_err(|_| CORRUPT)?;
    pixels.apply_orientation(orientation);
    Ok(pixels)
}

pub fn decode(source: &[u8]) -> Result<DynamicImage, &'static str> {
    if source.len() > MAX_FILE {
        return Err(FILE_TOO_LARGE);
    }
    let reader = Cursor::new(source);
    match image::guess_format(source) {
        Ok(ImageFormat::Png) => {
            // Check IHDR before processing auxiliary chunks or allocating the pixel buffer.
            let header = source.get(16..24).ok_or(CORRUPT)?;
            check_size(
                u32::from_be_bytes(header[..4].try_into().unwrap()),
                u32::from_be_bytes(header[4..].try_into().unwrap()),
            )?;
            if !source.ends_with(b"\0\0\0\0IEND\xaeB`\x82") {
                return Err(CORRUPT);
            }
            let mut limits = Limits::default();
            limits.max_alloc = Some(64 * 1024 * 1024);
            let decoder = PngDecoder::with_limits(reader, limits).map_err(|_| CORRUPT)?;
            if decoder.is_apng().map_err(|_| CORRUPT)? {
                return Err("Animated PNG is unsupported. Export one frame as a still PNG.");
            }
            oriented(decoder)
        }
        Ok(ImageFormat::Jpeg) => {
            // The JPEG decoder can otherwise recover partial scans from a truncated file.
            if !source.ends_with(&[0xff, 0xd9]) {
                return Err(CORRUPT);
            }
            oriented(JpegDecoder::new(reader).map_err(|_| CORRUPT)?)
        }
        _ => Err("Choose a still PNG or JPEG. Other image formats are unsupported."),
    }
}

pub fn preview(image: DynamicImage) -> RgbaImage {
    if image.width().max(image.height()) > PREVIEW_EDGE {
        image.thumbnail(PREVIEW_EDGE, PREVIEW_EDGE).into_rgba8()
    } else {
        image.into_rgba8()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageEncoder, Rgba};

    fn png() -> Vec<u8> {
        let pixels = RgbaImage::from_fn(2, 1, |x, _| Rgba([11, 22, 33, (127 * x) as u8]));
        let mut bytes = Cursor::new(Vec::new());
        pixels.write_to(&mut bytes, ImageFormat::Png).unwrap();
        bytes.into_inner()
    }

    #[test]
    fn retains_alpha_and_rejects_animation() {
        let mut source = png();
        assert_eq!(
            preview(decode(&source).unwrap()).as_raw(),
            &[11, 22, 33, 0, 11, 22, 33, 127]
        );
        // Valid two-frame acTL immediately after IHDR. Reject before decoding any frame.
        source.splice(33..33, *b"\0\0\0\x08acTL\0\0\0\x02\0\0\0\0\xf3\x8d\x93\x70");
        assert!(decode(&source).unwrap_err().contains("Animated"));
    }

    #[test]
    fn rotates_asymmetric_jpeg_exactly_once() {
        let pixels = image::RgbImage::from_fn(16, 32, |_, y| {
            if y < 16 {
                image::Rgb([250, 0, 0])
            } else {
                image::Rgb([0, 0, 250])
            }
        });
        let mut source = Vec::new();
        let mut encoder = image::codecs::jpeg::JpegEncoder::new(&mut source);
        // Little-endian TIFF, orientation 6 (90 degrees clockwise).
        encoder
            .set_exif_metadata(
                b"II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x06\0\0\0\0\0\0\0".to_vec(),
            )
            .unwrap();
        encoder.encode_image(&pixels).unwrap();
        let oriented = preview(decode(&source).unwrap());
        assert_eq!(oriented.dimensions(), (32, 16));
        assert!(oriented.get_pixel(0, 0)[2] > 240);
        assert!(oriented.get_pixel(31, 15)[0] > 240);
        source.pop();
        assert_eq!(decode(&source).unwrap_err(), CORRUPT);
    }

    #[test]
    fn bounds_input_pixels_and_preview_independently() {
        assert!(decode(&vec![0; MAX_FILE + 1])
            .unwrap_err()
            .contains("8 MiB"));
        assert!(decode(b"GIF89a").unwrap_err().contains("unsupported"));
        let mut bytes = png();
        bytes.pop();
        assert_eq!(decode(&bytes).unwrap_err(), CORRUPT);
        assert!(check_size(8192, 1024).is_ok());
        for (w, h) in [(8193_u32, 1_u32), (4096, 2049)] {
            bytes[16..20].copy_from_slice(&w.to_be_bytes());
            bytes[20..24].copy_from_slice(&h.to_be_bytes());
            assert_eq!(decode(&bytes).unwrap_err(), DIMENSIONS);
        }
        let small = preview(DynamicImage::new_rgba8(2048, 256));
        assert_eq!(small.dimensions(), (1536, 192));
    }
}
