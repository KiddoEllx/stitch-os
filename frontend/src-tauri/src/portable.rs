//! Version 2 wraps one untouched raster and one ordinary version 1 workspace.
//! Version 3 extends its header with oriented crop and local transform data.
//! The IPC write uses the same prefix with a zero checksum followed by a preview.
//! Version 4 appends five binary64 enhancement settings.
//! Version 5 appends a denoising method and a whole-percent strength.
//! Version 6 adds the oriented seed position, removal mode and tolerance.
//! Version 7 adds a maximum color count. All-zero removal bytes mean Off.
//! Version 8 adds a count and 1–32 strictly ascending hidden RGB triples.
//! Version 9 allows zero hidden colors and appends a minimum color width.
//! Version 10 has the version 9 fields, allows width zero for Off and selects
//! the distinct color rule. Versions 7 to 9 keep weighted median cut.
use crate::{enhance, raster, reference, thin};
use image::{GenericImageView, ImageFormat};

pub const MAX: usize = 16 * 1024 * 1024;
const MAGIC: &[u8] = b"STITCHOS";
const HEADER: usize = 52;
const TRANSFORMED: usize = 80;
const ENHANCED: usize = 120;
const DENOISED: usize = 122;
const MASKED: usize = 128;
const QUANTIZED: usize = 129;
const SEPARATED: usize = QUANTIZED + 1;
pub const MAX_REQUEST: usize = MAX + SEPARATED + 3 * 32 + 1 + raster::MAX_FILE;
const INVALID: &str = "Invalid embedded image or placement. Reopen a valid .stitchos copy.";

fn checksum(header: &[u8], source: &[u8]) -> u32 {
    let mut crc = crc32fast::Hasher::new();
    crc.update(&header[..48]);
    crc.update(&header[HEADER..]);
    crc.update(source);
    crc.finalize()
}

/// Return the embroidery bytes and the validated prefix to save or send to the viewer.
pub fn split(data: &[u8], opening: bool) -> Result<(&[u8], Vec<u8>), String> {
    if !data.starts_with(MAGIC) {
        return Ok((data, Vec::new()));
    }
    let size = match data.get(8) {
        Some(2) => HEADER,
        Some(3) => TRANSFORMED,
        Some(4) => ENHANCED,
        Some(5) => DENOISED,
        Some(6) => MASKED,
        Some(7) => QUANTIZED,
        Some(&version @ 8..=10) => {
            let count = usize::from(*data.get(QUANTIZED).ok_or(INVALID)?);
            let cleaned = version >= 9;
            if count > 32 || (count == 0 && !cleaned) {
                return Err(INVALID.into());
            }
            SEPARATED + 3 * count + usize::from(cleaned)
        }
        _ => return Err("Unsupported portable project version.".into()),
    };
    let header = data.get(..size).ok_or(INVALID)?;
    let number = |i| u32::from_le_bytes(header[i..i + 4].try_into().unwrap());
    let mm = |i| f64::from_le_bytes(header[i..i + 8].try_into().unwrap());
    let len = number(20) as usize;
    if len == 0
        || len > raster::MAX_FILE
        || size + len >= data.len()
        || header[10] > 1
        || header[11] > 100
        || !(-1e6..=1e6).contains(&mm(24))
        || !(-1e6..=1e6).contains(&mm(32))
        || !(0.001..=1e6).contains(&mm(40))
    {
        return Err(INVALID.into());
    }
    let px = |i| u32::from(u16::from_le_bytes(header[i..i + 2].try_into().unwrap()));
    if size >= TRANSFORMED
        && (px(56) == 0
            || px(58) == 0
            || px(52) + px(56) > number(12)
            || px(54) + px(58) > number(16)
            || !(0.001 / 8192.0..=8192e6).contains(&mm(60))
            || !(-180.0..=180.0).contains(&mm(68))
            || number(76) > 7)
    {
        return Err(INVALID.into());
    }
    if size == DENOISED && (!matches!(header[120], 1 | 2) || header[121] > 100) {
        return Err(INVALID.into());
    }
    if size >= QUANTIZED && !(2..=32).contains(&header[128]) {
        return Err(INVALID.into());
    }
    if size >= SEPARATED
        && header[SEPARATED..]
            .as_chunks::<3>()
            .0
            .windows(2)
            .any(|w| w[0] >= w[1])
    {
        return Err(INVALID.into());
    }
    let off = header[8] == 10 && header[size - 1] == 0;
    if header[8] >= 9 && !off && !thin::valid(header[size - 1]) {
        return Err(INVALID.into());
    }
    if size >= MASKED
        && (header[120] > 2 || header[121] > 100 || (header[120] == 0 && header[121] != 0))
    {
        return Err(INVALID.into());
    }
    let masked = size == MASKED || (size >= QUANTIZED && header[122..128] != [0; 6]);
    if masked && (px(122) >= number(12) || px(124) >= number(16) || !matches!(header[126], 1 | 2)) {
        return Err(INVALID.into());
    }
    if size >= ENHANCED {
        enhance::Settings {
            noise: None,
            brightness: mm(80),
            contrast: mm(88),
            saturation: mm(96),
            gamma: mm(104),
            sharpness: mm(112),
        }
        .validate()?;
    }
    let (source, workspace) = data[size..].split_at(len);
    let crc = checksum(header, source);
    if number(48) != if opening { crc } else { 0 } {
        return Err("Damaged embedded reference. Check the original project copy.".into());
    }
    let format = match header[9] {
        1 => ImageFormat::Png,
        2 => ImageFormat::Jpeg,
        _ => return Err(INVALID.into()),
    };
    if image::guess_format(source).ok() != Some(format) {
        return Err(INVALID.into());
    }
    let _slot = reference::IMPORT.lock().map_err(|_| INVALID)?;
    let image = raster::decode(source)?;
    if (number(12), number(16)) != (image.width(), image.height()) {
        return Err(INVALID.into());
    }
    if masked && image.get_pixel(px(122), px(124))[3] == 0 {
        return Err(INVALID.into());
    }
    let mut prefix = header.to_vec();
    if opening {
        prefix.extend(reference::packet(source, image));
    } else {
        prefix[48..52].copy_from_slice(&crc.to_le_bytes());
        prefix.extend_from_slice(source);
    }
    Ok((workspace, prefix))
}

pub fn assemble(mut prefix: Vec<u8>, workspace: Vec<u8>) -> Result<Vec<u8>, String> {
    let required = prefix.len() + workspace.len();
    if required > MAX {
        return Err(format!("Project requires {required} bytes; {MAX} bytes available (16 MiB). Use Session only or a smaller image."));
    }
    if prefix.is_empty() {
        return Ok(workspace);
    }
    prefix.extend(workspace);
    Ok(prefix)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn request() -> Vec<u8> {
        let mut png = Cursor::new(Vec::new());
        image::RgbaImage::from_fn(2, 1, |x, _| image::Rgba([0, 0, 0, (x * 255) as u8]))
            .write_to(&mut png, ImageFormat::Png)
            .unwrap();
        let mut bytes = b"STITCHOS\x02\x01\0\x28".to_vec();
        for n in [2, 1, png.position() as u32] {
            bytes.extend(n.to_le_bytes());
        }
        for mm in [3.5_f64, -7.0, 60.0] {
            bytes.extend(mm.to_le_bytes());
        }
        bytes.extend([0; 4]);
        bytes.extend(png.into_inner());
        bytes.extend(b"{}");
        bytes
    }

    #[test]
    fn hidden_reference_round_trip_and_corruption() {
        let input = request();
        let (workspace, prefix) = split(&input, false).unwrap();
        let mut saved = assemble(prefix, workspace.to_vec()).unwrap();
        let (json, response) = split(&saved, true).unwrap();
        assert_eq!(json, b"{}");
        assert_eq!(&response[..48], &input[..48]);
        assert_eq!(
            &response[HEADER + 16 + 8..],
            &input[HEADER..input.len() - 2]
        );
        assert_eq!(split(b"{}", true).unwrap(), (b"{}".as_slice(), vec![]));
        saved[HEADER + 30] ^= 1;
        assert!(split(&saved, true).is_err());
        for cut in [8, 9, HEADER, input.len() - 2] {
            assert!(split(&input[..cut], false).is_err());
        }
    }

    #[test]
    fn refuses_invalid_fields_and_mismatched_source_even_with_valid_crc() {
        for (offset, value) in [
            (8, 7),
            (9, 2),
            (10, 2),
            (11, 101),
            (12, 3),
            (16, 0),
            (23, 255),
            (HEADER, 0),
        ] {
            let mut input = request();
            input[offset] = value;
            assert!(split(&input, false).is_err());
            let crc = checksum(&input[..HEADER], &input[HEADER..input.len() - 2]);
            input[48..52].copy_from_slice(&crc.to_le_bytes());
            assert!(split(&input, true).is_err());
        }
        for (offset, number) in [(24, f64::NAN), (32, f64::INFINITY), (40, 0.0), (40, -1.0)] {
            let mut input = request();
            input[offset..offset + 8].copy_from_slice(&number.to_le_bytes());
            assert!(split(&input, false).is_err());
        }
    }

    #[test]
    fn transformed_header_is_checked_before_adoption() {
        let mut input = request();
        input[8] = 3;
        let mut extra = Vec::new();
        for n in [1_u16, 0, 1, 1] {
            extra.extend(n.to_le_bytes());
        }
        extra.extend(30_f64.to_le_bytes());
        extra.extend((-27.5_f64).to_le_bytes());
        extra.extend(3_u32.to_le_bytes());
        input.splice(HEADER..HEADER, extra.iter().copied());
        let (json, prefix) = split(&input, false).unwrap();
        let mut saved = assemble(prefix, json.to_vec()).unwrap();
        let (_, packet) = split(&saved, true).unwrap();
        assert_eq!(&packet[HEADER..TRANSFORMED], extra);
        assert_eq!(
            &packet[TRANSFORMED + 24..],
            &input[TRANSFORMED..input.len() - 2]
        );
        saved[76] ^= 1;
        assert!(split(&saved, true).is_err());
        for (i, v) in [(52, 2), (54, 1), (56, 0), (58, 0), (76, 8)] {
            let mut bad = input.clone();
            bad[i] = v;
            let crc = checksum(&bad[..TRANSFORMED], &bad[TRANSFORMED..bad.len() - 2]);
            bad[48..52].copy_from_slice(&crc.to_le_bytes());
            assert!(split(&bad, true).is_err());
        }
        for (i, v) in [(60, 0.0), (60, f64::INFINITY), (68, 181.0), (68, f64::NAN)] {
            let mut bad = input.clone();
            bad[i..i + 8].copy_from_slice(&v.to_le_bytes());
            assert!(split(&bad, false).is_err());
        }
    }

    #[test]
    fn enhanced_header_roundtrip_and_validation() {
        let mut input = request();
        input[8] = 4;
        let mut extra = vec![0; ENHANCED - HEADER];
        extra[4] = 2;
        extra[6] = 1;
        extra[8..16].copy_from_slice(&30_f64.to_le_bytes());
        for (i, v) in [-1_f64, 2., 0., 4., 1.25].into_iter().enumerate() {
            extra[28 + i * 8..36 + i * 8].copy_from_slice(&v.to_le_bytes());
        }
        input.splice(HEADER..HEADER, extra.iter().copied());
        let (json, prefix) = split(&input, false).unwrap();
        let mut saved = assemble(prefix, json.to_vec()).unwrap();
        assert_eq!(&split(&saved, true).unwrap().1[HEADER..ENHANCED], extra);
        saved[80] ^= 1;
        assert!(split(&saved, true).is_err());
        for (i, value) in [
            (80, -1.01_f64),
            (88, f64::NAN),
            (96, 2.1),
            (104, 0.24),
            (112, f64::INFINITY),
        ] {
            let mut bad = input.clone();
            bad[i..i + 8].copy_from_slice(&value.to_le_bytes());
            assert!(split(&bad, false).is_err());
            let crc = checksum(&bad[..ENHANCED], &bad[ENHANCED..bad.len() - 2]);
            bad[48..52].copy_from_slice(&crc.to_le_bytes());
            assert!(split(&bad, true).is_err());
        }
        input[8] = 5;
        input.splice(ENHANCED..ENHANCED, [1, 100]);
        let (json, prefix) = split(&input, false).unwrap();
        let mut saved = assemble(prefix, json.to_vec()).unwrap();
        assert_eq!(
            &split(&saved, true).unwrap().1[ENHANCED..DENOISED],
            &[1, 100]
        );
        saved[121] -= 1;
        assert!(split(&saved, true).is_err());
        for (offset, value) in [(120, 0), (120, 3), (121, 101)] {
            let mut bad = input.clone();
            bad[offset] = value;
            assert!(split(&bad, false).is_err());
            let crc = checksum(&bad[..DENOISED], &bad[DENOISED..bad.len() - 2]);
            bad[48..52].copy_from_slice(&crc.to_le_bytes());
            assert!(split(&bad, true).is_err());
        }
        input[8] = 6;
        input.splice(DENOISED..DENOISED, [1, 0, 0, 0, 2, 255]);
        let (json, prefix) = split(&input, false).unwrap();
        let mut saved = assemble(prefix, json.to_vec()).unwrap();
        assert_eq!(
            &split(&saved, true).unwrap().1[120..MASKED],
            &[1, 100, 1, 0, 0, 0, 2, 255]
        );
        saved[127] ^= 1;
        assert!(split(&saved, true).is_err());
        for (offset, value) in [
            (120, 0),
            (120, 3),
            (121, 101),
            (122, 0),
            (122, 2),
            (124, 1),
            (126, 0),
            (126, 3),
        ] {
            let mut bad = input.clone();
            bad[offset] = value;
            assert!(split(&bad, false).is_err());
            let crc = checksum(&bad[..MASKED], &bad[MASKED..bad.len() - 2]);
            bad[48..52].copy_from_slice(&crc.to_le_bytes());
            assert!(split(&bad, true).is_err());
        }
        input[8] = 7;
        input.insert(MASKED, 32);
        for masked in [true, false] {
            if !masked {
                input[120..128].fill(0);
            }
            let (json, prefix) = split(&input, false).unwrap();
            let mut saved = assemble(prefix, json.to_vec()).unwrap();
            assert_eq!(&split(&saved, true).unwrap().1[120..129], &input[120..129]);
            saved[128] = 2;
            assert!(split(&saved, true).is_err());
            for n in [0, 1, 33, 255] {
                let mut bad = input.clone();
                bad[128] = n;
                assert!(split(&bad, false).is_err());
            }
        }
        input[8] = 8;
        input.splice(QUANTIZED..QUANTIZED, [2, 0, 1, 2, 3, 4, 5]);
        let (json, prefix) = split(&input, false).unwrap();
        let mut saved = assemble(prefix, json.to_vec()).unwrap();
        assert_eq!(
            &split(&saved, true).unwrap().1[129..136],
            &[2, 0, 1, 2, 3, 4, 5]
        );
        saved[135] ^= 1;
        assert!(split(&saved, true).is_err());
        for n in [0, 33, 255] {
            let mut bad = input.clone();
            bad[129] = n;
            assert!(split(&bad, false).is_err());
        }
        assert!(split(&input[..129], false).is_err());
        let mut bad = input.clone();
        bad[133..136].copy_from_slice(&[0, 1, 2]);
        assert!(split(&bad, false).is_err());
        bad[133..136].fill(0);
        assert!(split(&bad, false).is_err());
        // Version 9 keeps the version 8 bytes and appends the width.
        for hidden in [true, false] {
            let mut input = input.clone();
            input[8] = 9;
            if !hidden {
                input.splice(QUANTIZED..136, [0]);
            }
            let end = if hidden { 136 } else { SEPARATED };
            input.insert(end, 5);
            let (json, prefix) = split(&input, false).unwrap();
            let mut saved = assemble(prefix, json.to_vec()).unwrap();
            assert_eq!(
                split(&saved, true).unwrap().1[QUANTIZED..=end],
                input[QUANTIZED..=end]
            );
            saved[end] = 7;
            assert!(split(&saved, true).is_err());
            for n in [0, 1, 2, 4, 6, 8, 255] {
                let mut bad = input.clone();
                bad[end] = n;
                assert!(split(&bad, false).is_err());
            }
            let mut bad = input.clone();
            bad[QUANTIZED] = 33;
            assert!(split(&bad, false).is_err());
            assert!(split(&input[..end], false).is_err());
            // Version 10 has the same fields. Only there may the width be Off.
            input[8] = 10;
            for width in [0, 3, 5, 7] {
                input[end] = width;
                let (json, prefix) = split(&input, false).unwrap();
                let mut saved = assemble(prefix, json.to_vec()).unwrap();
                assert_eq!(split(&saved, true).unwrap().1[..48], input[..48]);
                // The rule is covered by the checksum.
                saved[8] = 9;
                assert!(split(&saved, true).is_err());
            }
            for (offset, n) in [(end, 1), (end, 4), (end, 255), (QUANTIZED, 33), (128, 1)] {
                let mut bad = input.clone();
                bad[offset] = n;
                assert!(split(&bad, false).is_err());
            }
            input[8] = 11;
            assert!(split(&input, false).is_err());
        }
        input.drain(129..136);
        input[8] = 7;
        input[127] = 1;
        assert!(split(&input, false).is_err());
    }

    #[test]
    fn exact_combined_limit_includes_header_and_original() {
        let (_, prefix) = split(&request(), false).unwrap();
        for length in [MAX - 1, MAX, MAX + 1] {
            let result = assemble(prefix.clone(), vec![b' '; length - prefix.len()]);
            if length <= MAX {
                assert_eq!(result.unwrap().len(), length);
            } else {
                assert!(result.unwrap_err().contains("16777217"));
            }
        }
    }
}
