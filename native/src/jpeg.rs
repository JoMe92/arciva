//! JPEG encoding on all processor cores and reading parts of large photos.

use image::{metadata::Orientation, RgbImage};
use jpeg_encoder::{ColorType, Encoder, SamplingFactor};
use rayon::prelude::*;
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom};
use zune_jpeg::zune_core::{colorspace::ColorSpace, options::DecoderOptions};
use zune_jpeg::{JpegDecoder, SampleRatios, ScanlineReadStatus, ScanlineStatus};

/// Smaller photos are encoded in one piece, with Huffman tables made for them.
const MIN_PIXELS_PER_BAND: u32 = 1_000_000;
const START_OF_FRAME: u8 = 0xC0;
const START_OF_SCAN: u8 = 0xDA;

/// The Huffman decoder frequently looks a few bytes ahead and then rewinds.
/// BufReader::seek would discard the entire buffer at each such step.
pub struct Buffered<R>(pub BufReader<R>);

impl<R: Read> Read for Buffered<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        self.0.read(buf)
    }
}

impl<R: Read> BufRead for Buffered<R> {
    fn fill_buf(&mut self) -> io::Result<&[u8]> {
        self.0.fill_buf()
    }

    fn consume(&mut self, amount: usize) {
        self.0.consume(amount);
    }
}

impl<R: Read + Seek> Seek for Buffered<R> {
    fn seek(&mut self, from: SeekFrom) -> io::Result<u64> {
        if let SeekFrom::Current(delta) = from {
            self.0.seek_relative(delta)?;
            self.0.stream_position()
        } else {
            self.0.seek(from)
        }
    }
}

/// The same decoder as `image`, with just a stripe of decoded pixels in memory.
pub struct Scanlines<R> {
    decoder: JpegDecoder<R>,
    pub size: (u32, u32),
}

impl<R: BufRead + Seek> Scanlines<R> {
    pub fn open(mut input: R) -> Option<Self> {
        // We stop before the last row, so check for a truncated file up front.
        input.seek(SeekFrom::End(-2)).ok()?;
        let mut end = [0; 2];
        input.read_exact(&mut end).ok()?;
        if end != [0xFF, 0xD9] {
            return None;
        }
        input.rewind().ok()?;
        // Progressive and separate component scans buffer the whole image. Require
        // SOF0 and one scan of all three components within the first buffer.
        let header = input.fill_buf().ok()?;
        let (_, scan) = find_segments(header)?;
        // A scan header starts with the marker, length, then component count.
        if *header.get(scan)?.get(4)? != 3 {
            return None;
        }
        let options = DecoderOptions::default()
            .set_strict_mode(true)
            .set_max_width(u16::MAX as usize)
            .set_max_height(u16::MAX as usize)
            .jpeg_set_out_colorspace(ColorSpace::RGB);
        let mut decoder = JpegDecoder::new_with_options(input, options);
        decoder.decode_headers().ok()?;
        let info = decoder.info()?;
        let orientation = decoder
            .exif()
            .and_then(|exif| Orientation::from_exif_chunk(exif));
        if !info.sof.is_sequential_dct()
            || info.pixel_density != 8
            || info.components != 3
            || decoder.input_colorspace()? != ColorSpace::YCbCr
            || !matches!(
                info.sample_ratio,
                SampleRatios::None | SampleRatios::H | SampleRatios::HV
            )
            || !info.gain_map_info.is_empty()
            || info.multi_picture_information.is_some()
            || decoder.icc_profile().is_some()
            || orientation.is_some_and(|o| o != Orientation::NoTransforms)
        {
            return None;
        }
        Some(Self {
            decoder,
            size: (info.width.into(), info.height.into()),
        })
    }

    pub fn read(mut self, [x, y, width, height]: [u32; 4]) -> Option<RgbImage> {
        let mut scan = self.decoder.scanline_output();
        if scan.start().ok()? != ScanlineStatus::Ready {
            return None;
        }
        // Each call can stop at a codec block boundary. Earlier rows still have
        // to pass through the decoder, but no rows below this part are requested.
        while scan.output_scanline() < y as usize {
            let left = y as usize - scan.output_scanline();
            if !matches!(
                scan.skip_scanlines(left).ok()?,
                ScanlineReadStatus::RowsProcessed { rows: 1.. }
            ) {
                return None;
            }
        }
        let stride = scan.output_row_bytes()?;
        let mut row = vec![0; stride];
        let mut pixels = RgbImage::new(width, height);
        for dst in pixels.chunks_exact_mut(width as usize * 3) {
            if scan.read_scanlines(&mut row, stride).ok()?
                != (ScanlineReadStatus::RowsProcessed { rows: 1 })
            {
                return None;
            }
            let start = x as usize * 3;
            dst.copy_from_slice(row.get(start..start + dst.len())?);
        }
        Some(pixels)
    }
}

/// Keep complete source rows so that a horizontal pan doesn't need the file.
/// The decoder owns the scan position even when a scanline session is dropped.
pub struct Window<R> {
    pub jpeg: Scanlines<R>,
    rows: std::collections::VecDeque<Vec<u8>>,
    capacity: usize,
    next: usize,
}

impl<R: BufRead + Seek> Window<R> {
    pub fn new(jpeg: Scanlines<R>, bytes: usize) -> Self {
        let capacity = (bytes / (jpeg.size.0 as usize * 3)).min(2048);
        Self {
            jpeg,
            rows: Default::default(),
            capacity,
            next: 0,
        }
    }

    pub fn fits(&self, height: u32) -> bool {
        height as usize <= self.capacity
    }

    pub fn passed(&self, y: u32) -> bool {
        (y as usize) < self.next - self.rows.len()
    }

    /// The caller discards the window on error. Keep some earlier rows after
    /// a backward miss so that the next small upward step can use them.
    pub fn read(&mut self, [x, y, width, height]: [u32; 4], backwards: bool) -> Option<RgbImage> {
        if self.passed(y) || !self.fits(height) {
            return None;
        }
        let top = y as usize;
        let end = top + height as usize;
        if end > self.next {
            let from = if backwards {
                end.saturating_sub(self.capacity)
            } else {
                top
            };
            let mut scan = self.jpeg.decoder.scanline_output();
            if scan.start().ok()? != ScanlineStatus::Ready || scan.output_scanline() != self.next {
                return None;
            }
            if self.next < from {
                self.rows.clear();
                while scan.output_scanline() < from {
                    let left = from - scan.output_scanline();
                    if !matches!(
                        scan.skip_scanlines(left).ok()?,
                        ScanlineReadStatus::RowsProcessed { rows: 1.. }
                    ) {
                        return None;
                    }
                }
                self.next = from;
            }
            let stride = scan.output_row_bytes()?;
            while self.next < end {
                let mut row = if self.rows.len() == self.capacity {
                    self.rows.pop_front()?
                } else {
                    vec![0; stride]
                };
                if scan.read_scanlines(&mut row, stride).ok()?
                    != (ScanlineReadStatus::RowsProcessed { rows: 1 })
                {
                    return None;
                }
                self.rows.push_back(row);
                self.next += 1;
            }
        }
        let start = x as usize * 3;
        let offset = top.checked_sub(self.next - self.rows.len())?;
        let mut pixels = RgbImage::new(width, height);
        for (i, dst) in pixels.chunks_exact_mut(width as usize * 3).enumerate() {
            dst.copy_from_slice(self.rows.get(offset + i)?.get(start..start + dst.len())?);
        }
        Some(pixels)
    }
}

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
            jpeg.extend_from_slice(&band[..scan.end]);
            // Marker, length and precision come before the height.
            jpeg[frame + 5..frame + 7].copy_from_slice(&height.to_be_bytes());
        } else {
            jpeg.extend_from_slice(&[0xFF, 0xD0 + ((index - 1) % 8) as u8]);
        }
        jpeg.extend_from_slice(&band[scan.end..band.len() - 2]);
    }
    jpeg.extend_from_slice(&[0xFF, 0xD9]);
    Ok(jpeg)
}

/// Start of the baseline frame and extent of the first scan header.
fn find_segments(jpeg: &[u8]) -> Option<(usize, std::ops::Range<usize>)> {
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
            return Some((frame?, at..next));
        }
        at = next;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn scanline_rewinds_keep_the_unread_buffer() {
        let mut input = Buffered(BufReader::with_capacity(8, Cursor::new(b"abcdefghijk")));
        let mut bytes = [0; 6];
        input.read_exact(&mut bytes).unwrap();
        assert_eq!(input.seek(SeekFrom::Current(-4)).unwrap(), 2);
        assert_eq!(input.0.buffer(), b"cdefgh");
        input.read_exact(&mut bytes).unwrap();
        assert_eq!(&bytes, b"cdefgh");
    }

    #[test]
    fn scanlines_require_an_upright_single_scan_jpeg() {
        let make = |orientation, progressive, separate, profile| {
            let mut jpeg = Vec::new();
            let mut encoder = Encoder::new(&mut jpeg, 94);
            encoder.set_progressive(progressive);
            encoder.set_optimized_huffman_tables(separate);
            let mut exif = *b"II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x01\0\0\0\0\0\0\0";
            exif[18] = orientation;
            encoder.add_exif_metadata(&exif).unwrap();
            if profile {
                encoder.add_icc_profile(b"profile").unwrap();
            }
            encoder
                .encode(&[80; 48 * 48 * 3], 48, 48, ColorType::Rgb)
                .unwrap();
            jpeg
        };
        let supported = |bytes: &[u8]| Scanlines::open(Cursor::new(bytes)).is_some();
        let plain = make(1, false, false, false);
        assert!(supported(&plain));
        assert!(!supported(&plain[..plain.len() - 3]));
        assert!(!supported(b"not a JPEG"));
        assert!(!supported(&make(6, false, false, false)));
        assert!(!supported(&make(2, false, false, false)));
        assert!(!supported(&make(1, true, false, false)));
        assert!(!supported(&make(1, false, true, false)));
        assert!(!supported(&make(1, false, false, true)));
    }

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
