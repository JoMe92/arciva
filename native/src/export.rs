//! Encoders for exported photos.

use crate::jpeg;
use crate::photo::{flatten, Decoded, Rendered};
use flate2::{Compress, Compression, FlushCompress, Status};
use image::codecs::{png::PngEncoder, tiff::TiffEncoder as WholeTiffEncoder};
use image::{DynamicImage, ImageEncoder, ImageResult, RgbImage, RgbaImage};
use jpeg_encoder::SamplingFactor;
use rayon::prelude::*;
use std::io::{Cursor, Seek, Write};
use tiff::encoder::{Rational, TiffEncoder};
use tiff::tags::{Tag, Type};
use tiff::Directory;

/// Rows are compressed in blocks of about this size, one per processor core.
const BLOCK_BYTES: usize = 512 * 1024;
/// Higher levels take twice as long for files that are 5 % smaller.
const LEVEL: u32 = 3;
/// Below this, a JPEG is of no use.
const LOWEST_QUALITY: u8 = 20;

#[derive(Clone, Copy)]
pub enum Format {
    Jpeg { quality: u8 },
    Png,
    Tiff,
}

impl Format {
    pub fn parse(name: &str, quality: u8) -> Result<Self, String> {
        match name {
            "JPEG" => Ok(Format::Jpeg { quality }),
            "PNG" => Ok(Format::Png),
            "TIFF" => Ok(Format::Tiff),
            _ => Err(format!("unsupported format: {name}")),
        }
    }
}

/// `max_bytes` limits the size of a JPEG, at the cost of its quality.
pub fn encode(
    photo: Rendered,
    format: Format,
    max_bytes: Option<usize>,
) -> Result<Vec<u8>, String> {
    match format {
        Format::Jpeg { quality } => {
            let size = "unexpected image size";
            let image = if photo.has_alpha {
                let rgba = RgbaImage::from_raw(photo.width, photo.height, photo.pixels);
                flatten(DynamicImage::ImageRgba8(rgba.ok_or(size)?))
            } else {
                RgbImage::from_raw(photo.width, photo.height, photo.pixels).ok_or(size)?
            };
            encode_jpeg(&image, photo.icc.as_deref(), quality, max_bytes)
        }
        Format::Png => encode_png(&photo),
        Format::Tiff => encode_tiff(&photo),
    }
}

/// The best quality up to `quality` that is small enough.
fn encode_jpeg(
    image: &RgbImage,
    icc: Option<&[u8]>,
    quality: u8,
    max_bytes: Option<usize>,
) -> Result<Vec<u8>, String> {
    let encode = |quality| jpeg::encode(image, icc, quality, SamplingFactor::F_1_1);
    let best = encode(quality)?;
    let Some(most) = max_bytes.filter(|most| best.len() > *most) else {
        return Ok(best);
    };
    let mut fitting = None;
    let (mut low, mut high) = (LOWEST_QUALITY, quality.saturating_sub(1));
    while low <= high {
        let middle = low + (high - low) / 2;
        let file = encode(middle)?;
        if file.len() <= most {
            fitting = Some(file);
            low = middle + 1;
        } else {
            high = middle - 1;
        }
    }
    fitting.ok_or_else(|| "it does not fit into the largest file size".into())
}

/// A PNG or TIFF with more than 8 bits per color, if the photo has them. Nothing for
/// other photos and formats, which `encode` is for.
pub fn encode_deep(photo: &Decoded, format: Format) -> Option<Vec<u8>> {
    let color = photo.image.color();
    if color.bytes_per_pixel() <= color.channel_count() {
        return None;
    }
    let mut out = Cursor::new(Vec::new());
    match format {
        Format::Jpeg { .. } => return None,
        Format::Png => write_whole(photo, PngEncoder::new(&mut out)),
        Format::Tiff => write_whole(photo, WholeTiffEncoder::new(&mut out)),
    }
    // Some kinds of pixels do not exist in both formats.
    .ok()?;
    Some(out.into_inner())
}

fn write_whole(photo: &Decoded, mut encoder: impl ImageEncoder) -> ImageResult<()> {
    if let Some(icc) = photo.icc() {
        // Both formats have profiles.
        let _ = encoder.set_icc_profile(icc.to_vec());
    }
    photo.image.write_with_encoder(encoder)
}

fn row_bytes(photo: &Rendered) -> (usize, usize) {
    let channels = if photo.has_alpha { 4 } else { 3 };
    (channels, photo.width as usize * channels)
}

fn rows_per_block(row: usize) -> usize {
    (BLOCK_BYTES / row).max(1)
}

/// Raw deflate. All blocks but the last end at a byte boundary, so that the results
/// can be joined to one stream.
fn deflate(bytes: &[u8], zlib_header: bool, last: bool) -> Result<Vec<u8>, String> {
    let mut encoder = Compress::new(Compression::new(LEVEL), zlib_header);
    let mut out = Vec::with_capacity(bytes.len() / 2 + 1024);
    let flush = if last {
        FlushCompress::Finish
    } else {
        FlushCompress::Sync
    };
    loop {
        let read = encoder.total_in() as usize;
        let status = encoder
            .compress_vec(&bytes[read..], &mut out, flush)
            .map_err(|e| e.to_string())?;
        // A full buffer means that there may be more to come.
        let done = match status {
            Status::StreamEnd => true,
            _ => !last && encoder.total_in() as usize == bytes.len() && out.len() < out.capacity(),
        };
        if done {
            return Ok(out);
        }
        out.reserve(out.capacity().max(1024));
    }
}

fn paeth(a: u8, b: u8, c: u8) -> u8 {
    let (a, b, c) = (a as i16, b as i16, c as i16);
    let (pa, pb, pc) = ((b - c).abs(), (a - c).abs(), (a + b - 2 * c).abs());
    if pa <= pb && pa <= pc {
        a as u8
    } else if pb <= pc {
        b as u8
    } else {
        c as u8
    }
}

/// Appends a row with the PNG filter that leaves the smallest differences.
fn filter_row(row: &[u8], above: &[u8], bpp: usize, scratch: &mut Vec<u8>, out: &mut Vec<u8>) {
    let mut best = u64::MAX;
    let start = out.len();
    out.resize(start + 1 + row.len(), 0);
    for kind in 1..=4u8 {
        scratch.clear();
        let (head, tail) = row.split_at(bpp);
        let (above_head, above_tail) = above.split_at(bpp);
        match kind {
            1 => {
                scratch.extend_from_slice(head);
                scratch.extend(tail.iter().zip(row).map(|(x, a)| x.wrapping_sub(*a)));
            }
            2 => scratch.extend(row.iter().zip(above).map(|(x, b)| x.wrapping_sub(*b))),
            3 => {
                let first = head.iter().zip(above_head);
                scratch.extend(first.map(|(x, b)| x.wrapping_sub(b / 2)));
                let rest = tail.iter().zip(row).zip(above_tail);
                scratch.extend(
                    rest.map(|((x, a), b)| x.wrapping_sub(((*a as u16 + *b as u16) / 2) as u8)),
                );
            }
            _ => {
                let first = head.iter().zip(above_head);
                scratch.extend(first.map(|(x, b)| x.wrapping_sub(*b)));
                let rest = tail.iter().zip(row).zip(above_tail).zip(above);
                scratch.extend(rest.map(|(((x, a), b), c)| x.wrapping_sub(paeth(*a, *b, *c))));
            }
        }
        let cost: u64 = scratch
            .iter()
            .map(|v| (*v as i8).unsigned_abs() as u64)
            .sum();
        if cost < best {
            best = cost;
            out[start] = kind;
            out[start + 1..].copy_from_slice(scratch);
        }
    }
}

fn adler32(bytes: &[u8], mut sum: (u32, u32)) -> (u32, u32) {
    // The largest number of bytes before the sums can exceed 32 bits.
    for chunk in bytes.chunks(5552) {
        for byte in chunk {
            sum.0 += *byte as u32;
            sum.1 += sum.0;
        }
        sum = (sum.0 % 65521, sum.1 % 65521);
    }
    sum
}

fn png_chunk(out: &mut Vec<u8>, kind: &[u8; 4], parts: &[&[u8]]) {
    let length: usize = parts.iter().map(|part| part.len()).sum();
    out.extend_from_slice(&(length as u32).to_be_bytes());
    out.extend_from_slice(kind);
    let mut crc = flate2::Crc::new();
    crc.update(kind);
    for part in parts {
        out.extend_from_slice(part);
        crc.update(part);
    }
    out.extend_from_slice(&crc.sum().to_be_bytes());
}

fn encode_png(photo: &Rendered) -> Result<Vec<u8>, String> {
    let (bpp, row) = row_bytes(photo);
    let block = rows_per_block(row) * row;
    let blocks = photo.pixels.len().div_ceil(block);
    let empty = vec![0; row];
    let parts = (0..blocks)
        .into_par_iter()
        .map(|index| {
            let start = index * block;
            let end = (start + block).min(photo.pixels.len());
            let mut filtered = Vec::with_capacity(end - start + (end - start) / row);
            let mut scratch = Vec::with_capacity(row);
            for at in (start..end).step_by(row) {
                let above = match at {
                    0 => &empty,
                    _ => &photo.pixels[at - row..at],
                };
                let current = &photo.pixels[at..at + row];
                filter_row(current, above, bpp, &mut scratch, &mut filtered);
            }
            let compressed = deflate(&filtered, false, index + 1 == blocks)?;
            Ok((filtered, compressed))
        })
        .collect::<Result<Vec<_>, String>>()?;

    let mut out = b"\x89PNG\r\n\x1a\n".to_vec();
    let color_type = if photo.has_alpha { 6 } else { 2 };
    png_chunk(
        &mut out,
        b"IHDR",
        &[
            &photo.width.to_be_bytes(),
            &photo.height.to_be_bytes(),
            &[8, color_type, 0, 0, 0],
        ],
    );
    if let Some(icc) = &photo.icc {
        let profile = deflate(icc, true, true)?;
        png_chunk(&mut out, b"iCCP", &[b"ICC Profile\0\0", &profile]);
    }
    let mut sum = (1, 0);
    for (index, (filtered, compressed)) in parts.iter().enumerate() {
        sum = adler32(filtered, sum);
        let header: &[u8] = if index == 0 { &[0x78, 0x9C] } else { &[] };
        let checksum = ((sum.1 << 16) | sum.0).to_be_bytes();
        let trailer: &[u8] = if index + 1 == blocks { &checksum } else { &[] };
        png_chunk(&mut out, b"IDAT", &[header, compressed, trailer]);
    }
    png_chunk(&mut out, b"IEND", &[]);
    Ok(out)
}

fn encode_tiff(photo: &Rendered) -> Result<Vec<u8>, String> {
    let mut out = Cursor::new(Vec::new());
    write_tiff(photo, &mut out).map_err(|e| e.to_string())?;
    Ok(out.into_inner())
}

fn write_tiff<W: Write + Seek>(photo: &Rendered, out: W) -> Result<(), tiff::TiffError> {
    let (channels, row) = row_bytes(photo);
    let rows = rows_per_block(row);
    let strips = photo
        .pixels
        .par_chunks(rows * row)
        .map(|strip| {
            // The horizontal predictor: differences to the pixel on the left.
            let mut differences = strip.to_vec();
            for (target, source) in differences
                .chunks_exact_mut(row)
                .zip(strip.chunks_exact(row))
            {
                for (value, left) in target[channels..].iter_mut().zip(source) {
                    *value = value.wrapping_sub(*left);
                }
            }
            deflate(&differences, true, true)
        })
        .collect::<Result<Vec<_>, String>>()
        .map_err(std::io::Error::other)?;

    let mut encoder = TiffEncoder::new(out)?;
    let mut page = encoder.image_directory()?;
    let mut offsets = Vec::with_capacity(strips.len());
    let mut lengths = Vec::with_capacity(strips.len());
    for strip in &strips {
        offsets.push(page.write_data(strip.as_slice())? as u32);
        lengths.push(strip.len() as u32);
    }
    page.write_tag(Tag::ImageWidth, photo.width)?;
    page.write_tag(Tag::ImageLength, photo.height)?;
    page.write_tag(Tag::BitsPerSample, vec![8u16; channels].as_slice())?;
    page.write_tag(Tag::Compression, 8u16)?;
    page.write_tag(Tag::PhotometricInterpretation, 2u16)?;
    page.write_tag(Tag::StripOffsets, offsets.as_slice())?;
    page.write_tag(Tag::SamplesPerPixel, channels as u16)?;
    page.write_tag(Tag::RowsPerStrip, rows as u32)?;
    page.write_tag(Tag::StripByteCounts, lengths.as_slice())?;
    page.write_tag(Tag::XResolution, Rational { n: 72, d: 1 })?;
    page.write_tag(Tag::YResolution, Rational { n: 72, d: 1 })?;
    page.write_tag(Tag::PlanarConfiguration, 1u16)?;
    page.write_tag(Tag::ResolutionUnit, 2u16)?;
    page.write_tag(Tag::Predictor, 2u16)?;
    if photo.has_alpha {
        // Transparency that is not multiplied into the colors.
        page.write_tag(Tag::ExtraSamples, 2u16)?;
    }
    if let Some(icc) = &photo.icc {
        let entry = page.write_entry_bytes(Type::UNDEFINED, icc)?;
        page.extend_from(&Directory::from_iter([(Tag::IccProfile, entry)]));
    }
    page.finish()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::ImageDecoder;

    fn photo(width: u32, height: u32, has_alpha: bool) -> Rendered {
        let channels = if has_alpha { 4 } else { 3 };
        let count = (width * height * channels) as usize;
        // Smooth areas and noise, so that all filters are used.
        let mut noise = 7u32;
        let pixels = (0..count).map(|i| {
            noise = noise.wrapping_mul(1664525).wrapping_add(1013904223);
            if i / 5000 % 2 == 0 {
                (i / 300) as u8
            } else {
                (noise >> 24) as u8
            }
        });
        Rendered {
            pixels: pixels.collect(),
            has_alpha,
            width,
            height,
            icc: Some(b"a color profile".to_vec()),
            film: Default::default(),
        }
    }

    #[test]
    fn png_and_tiff_are_lossless() {
        // One pixel, a few rows, and more than one block.
        for (width, height) in [(1, 1), (37, 5), (1500, 900)] {
            for has_alpha in [false, true] {
                for name in ["PNG", "TIFF"] {
                    let format = Format::parse(name, 0).unwrap();
                    let expected = photo(width, height, has_alpha);
                    let file = encode(photo(width, height, has_alpha), format, None).unwrap();
                    let mut decoder = image::ImageReader::new(Cursor::new(&file))
                        .with_guessed_format()
                        .unwrap()
                        .into_decoder()
                        .unwrap();
                    // The TIFF reader ignores profiles that are large for the image.
                    if width > 100 {
                        assert_eq!(decoder.icc_profile().unwrap(), expected.icc, "{name}");
                    }
                    let decoded = DynamicImage::from_decoder(decoder).unwrap();
                    assert_eq!(decoded.color().has_alpha(), has_alpha);
                    assert_eq!((decoded.width(), decoded.height()), (width, height));
                    assert!(decoded.as_bytes() == expected.pixels);
                }
            }
        }
    }

    #[test]
    fn jpegs_get_as_small_as_asked() {
        let format = Format::Jpeg { quality: 90 };
        let best = encode(photo(300, 200, false), format, None).unwrap();
        let same = encode(photo(300, 200, false), format, Some(best.len())).unwrap();
        assert!(same == best);
        let most = best.len() * 2 / 3;
        let small = encode(photo(300, 200, false), format, Some(most)).unwrap();
        assert!(small.len() <= most && small.len() > most / 2);
        assert!(encode(photo(300, 200, false), format, Some(100)).is_err());
    }

    #[test]
    fn all_bits_survive_turning() {
        use crate::photo::open;
        use image::{ImageBuffer, ImageFormat, Luma, Rgb};
        let rgb = ImageBuffer::from_fn(40, 20, |x, y| Rgb([x as u16 * 999, y as u16 * 777, 12345]));
        let gray = ImageBuffer::from_fn(40, 20, |x, _| Luma([x as u16 * 999]));
        for image in [DynamicImage::from(rgb), DynamicImage::from(gray)] {
            for (name, kind) in [("PNG", ImageFormat::Png), ("TIFF", ImageFormat::Tiff)] {
                let mut source = Cursor::new(Vec::new());
                image.write_to(&mut source, kind).unwrap();
                let photo = open(source.get_ref(), 1).unwrap();
                let file = encode_deep(&photo, Format::parse(name, 0).unwrap()).unwrap();
                assert!(image::load_from_memory(&file).unwrap() == image.rotate90());
                assert!(encode_deep(&photo, Format::Jpeg { quality: 90 }).is_none());
            }
        }
        let flat = encode(photo(4, 4, false), Format::Png, None).unwrap();
        assert!(encode_deep(&open(&flat, 1).unwrap(), Format::Png).is_none());
    }

    #[test]
    fn jpeg_shows_transparency_in_white() {
        let mut transparent = photo(16, 16, true);
        transparent.pixels = [200, 0, 0, 0].repeat(256);
        let file = encode(transparent, Format::Jpeg { quality: 90 }, None).unwrap();
        let decoded = image::load_from_memory(&file).unwrap().into_rgb8();
        assert!(decoded.pixels().all(|p| p.0.iter().all(|v| *v > 250)));
    }

    #[test]
    fn unknown_formats_are_errors() {
        assert!(Format::parse("WEBP", 90).is_err());
    }
}
