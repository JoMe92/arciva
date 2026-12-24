//! JPEG encoding on all processor cores.

use image::RgbImage;
use jpeg_encoder::{ColorType, Encoder, SamplingFactor};
use rayon::prelude::*;

/// Smaller photos are encoded in one piece, with Huffman tables made for them.
const MIN_PIXELS_PER_BAND: u32 = 1_000_000;
const START_OF_FRAME: u8 = 0xC0;
const START_OF_SCAN: u8 = 0xDA;

/// The JPEG format allows restart markers, after which decoding does not depend on
/// what came before. So a photo can be cut into bands that are encoded in parallel.
pub fn encode(
    image: &RgbImage,
    icc: Option<&[u8]>,
    quality: u8,
    sampling: SamplingFactor,
) -> Result<Vec<u8>, String> {
    let side = |value: u32| u16::try_from(value).map_err(|_| "image too large for JPEG");
    let (width, height) = (side(image.width())?, side(image.height())?);
    let block = match sampling {
        SamplingFactor::F_1_1 => 8,
        _ => 16,
    };
    let blocks_per_row = image.width().div_ceil(block);
    let rows = MIN_PIXELS_PER_BAND
        .div_ceil(image.width() * block)
        // The number of blocks in a band is stored in 16 bits.
        .min(u16::MAX as u32 / blocks_per_row);
    if image.height() <= rows * block {
        let mut jpeg = Vec::new();
        let mut encoder = Encoder::new(&mut jpeg, quality);
        encoder.set_sampling_factor(sampling);
        encoder.set_optimized_huffman_tables(true);
        if let Some(icc) = icc {
            encoder.add_icc_profile(icc).map_err(|e| e.to_string())?;
        }
        encoder
            .encode(image.as_raw(), width, height, ColorType::Rgb)
            .map_err(|e| e.to_string())?;
        return Ok(jpeg);
    }

    let row_bytes = image.width() as usize * 3;
    let bands = image
        .as_raw()
        .par_chunks(row_bytes * (rows * block) as usize)
        .enumerate()
        .map(|(index, pixels)| {
            let mut jpeg = Vec::with_capacity(pixels.len() / 8);
            let mut encoder = Encoder::new(&mut jpeg, quality);
            encoder.set_sampling_factor(sampling);
            encoder.set_restart_interval((blocks_per_row * rows) as u16);
            if let Some(icc) = icc.filter(|_| index == 0) {
                encoder.add_icc_profile(icc).map_err(|e| e.to_string())?;
            }
            let band_height = (pixels.len() / row_bytes) as u16;
            encoder
                .encode(pixels, width, band_height, ColorType::Rgb)
                .map_err(|e| e.to_string())?;
            Ok(jpeg)
        })
        .collect::<Result<Vec<_>, String>>()?;

    let mut jpeg = Vec::with_capacity(bands.iter().map(Vec::len).sum());
    for (index, band) in bands.iter().enumerate() {
        let (frame, scan) = find_segments(band).ok_or("unexpected JPEG structure")?;
        if index == 0 {
            jpeg.extend_from_slice(&band[..scan]);
            // Marker, length and precision come before the height.
            jpeg[frame + 5..frame + 7].copy_from_slice(&height.to_be_bytes());
        } else {
            jpeg.extend_from_slice(&[0xFF, 0xD0 + ((index - 1) % 8) as u8]);
        }
        jpeg.extend_from_slice(&band[scan..band.len() - 2]);
    }
    jpeg.extend_from_slice(&[0xFF, 0xD9]);
    Ok(jpeg)
}

/// Positions of the frame header and of the compressed data.
fn find_segments(jpeg: &[u8]) -> Option<(usize, usize)> {
    let mut frame = None;
    let mut at = 2;
    loop {
        let [0xFF, marker, high, low] = *jpeg.get(at..at + 4)? else {
            return None;
        };
        if marker == START_OF_FRAME {
            frame = Some(at);
        }
        let next = at + 2 + u16::from_be_bytes([high, low]) as usize;
        if marker == START_OF_SCAN {
            return Some((frame?, next));
        }
        at = next;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bands_show_the_same_photo() {
        // The last band is not a multiple of the block size, and there are more
        // bands than different restart markers.
        let image = RgbImage::from_fn(3001, 3503, |x, y| {
            image::Rgb([(x / 12) as u8, (y / 14) as u8, ((x + y) / 30) as u8])
        });
        for sampling in [SamplingFactor::F_1_1, SamplingFactor::F_2_2] {
            let jpeg = encode(&image, Some(b"profile"), 95, sampling).unwrap();
            let decoded = image::load_from_memory(&jpeg).unwrap().into_rgb8();
            assert_eq!(decoded.dimensions(), image.dimensions());
            let largest = decoded
                .as_raw()
                .iter()
                .zip(image.as_raw())
                .map(|(a, b)| a.abs_diff(*b))
                .max();
            assert!(largest < Some(12), "{largest:?}");
        }
    }
}
