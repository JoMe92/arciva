use crate::jpeg;
use fast_image_resize::{images::Image, images::ImageRef, PixelType, ResizeOptions, Resizer};
use image::{imageops, DynamicImage, ImageDecoder, ImageReader, Limits, RgbImage, RgbaImage};
use jpeg_encoder::SamplingFactor;
use quickfix_renderer::{operations, QuickFixAdjustments};
use std::io::Cursor;

const DERIVATIVE_QUALITY: u8 = 85;
/// Enough for 200 megapixels at 8 bit and 50 megapixels at 16 bit.
const MAX_DECODED_BYTES: u64 = 1024 * 1024 * 1024;

pub struct Derivative {
    pub jpeg: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

pub struct Processed {
    pub width: u32,
    pub height: u32,
    pub fingerprint: String,
    pub derivatives: Vec<Derivative>,
}

pub struct Rendered {
    /// 8-bit RGB, or RGBA if the source has transparency.
    pub pixels: Vec<u8>,
    pub has_alpha: bool,
    pub width: u32,
    pub height: u32,
    pub icc: Option<Vec<u8>>,
}

pub struct Decoded {
    pub image: DynamicImage,
    icc: Option<Vec<u8>>,
}

impl Decoded {
    /// The color profile of the pixels as they are.
    pub fn icc(&self) -> Option<&[u8]> {
        self.icc.as_deref()
    }

    /// The color profile once the pixels are 8-bit RGB. One for gray does not fit then.
    fn into_rgb(self) -> (DynamicImage, Option<Vec<u8>>) {
        let is_rgb = self.image.color().has_color();
        (self.image, self.icc.filter(|_| is_rgb))
    }
}

/// Decodes to an upright image.
fn decode(bytes: &[u8]) -> Result<Decoded, String> {
    let mut reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| e.to_string())?;
    let mut limits = Limits::default();
    limits.max_alloc = Some(MAX_DECODED_BYTES);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|e| e.to_string())?;
    let icc = decoder.icc_profile().ok().flatten();
    let orientation = decoder.orientation().map_err(|e| e.to_string())?;
    let mut image = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    image.apply_orientation(orientation);
    Ok(Decoded { image, icc })
}

/// Decodes to an upright image and turns it clockwise.
pub fn open(bytes: &[u8], quarters: u8) -> Result<Decoded, String> {
    let mut photo = decode(bytes)?;
    photo.image = match quarters % 4 {
        1 => photo.image.rotate90(),
        2 => photo.image.rotate180(),
        3 => photo.image.rotate270(),
        _ => photo.image,
    };
    Ok(photo)
}

/// Turns by quarters of a full turn, clockwise.
pub fn turned(image: RgbImage, quarters: u8) -> RgbImage {
    match quarters % 4 {
        1 => imageops::rotate90(&image),
        2 => imageops::rotate180(&image),
        3 => imageops::rotate270(&image),
        _ => image,
    }
}

/// Size after limiting the long edge, without enlarging.
fn fit(width: u32, height: u32, long_edge: u32) -> (u32, u32) {
    let longest = width.max(height);
    if longest <= long_edge {
        return (width, height);
    }
    let scale = long_edge as f64 / longest as f64;
    let side = |value: u32| ((value as f64 * scale).round() as u32).max(1);
    (side(width), side(height))
}

/// Drops the alpha channel and shows transparent areas in white.
pub fn flatten(image: DynamicImage) -> RgbImage {
    if !image.color().has_alpha() {
        return image.into_rgb8();
    }
    let rgba = image.into_rgba8();
    RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
        let [r, g, b, a] = rgba.get_pixel(x, y).0;
        let over_white =
            |value: u8| ((value as u32 * a as u32 + 255 * (255 - a as u32) + 127) / 255) as u8;
        image::Rgb([over_white(r), over_white(g), over_white(b)])
    })
}

fn resize_pixels(
    pixels: &[u8],
    (from_width, from_height): (u32, u32),
    (width, height): (u32, u32),
    pixel_type: PixelType,
) -> Result<Vec<u8>, String> {
    let source =
        ImageRef::new(from_width, from_height, pixels, pixel_type).map_err(|e| e.to_string())?;
    let mut target = Image::new(width, height, pixel_type);
    // The default is a Lanczos convolution, the same filter Pillow calls LANCZOS.
    Resizer::new()
        .resize(&source, &mut target, &ResizeOptions::new())
        .map_err(|e| e.to_string())?;
    Ok(target.into_vec())
}

fn resize(image: &RgbImage, width: u32, height: u32) -> Result<RgbImage, String> {
    let pixels = resize_pixels(
        image.as_raw(),
        image.dimensions(),
        (width, height),
        PixelType::U8x3,
    )?;
    RgbImage::from_raw(width, height, pixels).ok_or_else(|| "resize failed".into())
}

fn encode(image: &RgbImage, icc: Option<&[u8]>) -> Result<Vec<u8>, String> {
    jpeg::encode(image, icc, DERIVATIVE_QUALITY, SamplingFactor::F_2_2)
}

pub fn process(bytes: &[u8], sizes: &[u32], quarters: u8) -> Result<Processed, String> {
    let (image, icc) = decode(bytes)?.into_rgb();
    let (mut width, mut height) = (image.width(), image.height());

    // Photos with equal fingerprints are treated as duplicates, so the hash covers
    // the pixels as stored in the file, including transparency and all 16 bits.
    let mut hasher = blake3::Hasher::new();
    hasher.update(&width.to_le_bytes());
    hasher.update(&height.to_le_bytes());
    if !matches!(image, DynamicImage::ImageRgb8(_)) {
        hasher.update(format!("{:?}", image.color()).as_bytes());
    }
    hasher.update_rayon(image.as_bytes());
    let image = flatten(image);

    // From large to small, so each size is made from the previous one.
    let mut order: Vec<usize> = (0..sizes.len()).collect();
    order.sort_by_key(|&index| std::cmp::Reverse(sizes[index]));
    let mut derivatives: Vec<Option<Derivative>> = sizes.iter().map(|_| None).collect();
    let mut current = image;
    let mut quarters_left = quarters % 4;
    for index in order {
        let (w, h) = fit(width, height, sizes[index]);
        if (w, h) != current.dimensions() {
            current = resize(&current, w, h)?;
        }
        // Once, and only after the first resize, as there are far fewer pixels then.
        let (mut w, mut h) = (w, h);
        if quarters_left != 0 {
            current = turned(current, quarters_left);
            quarters_left = 0;
            if quarters % 2 == 1 {
                (width, height) = (height, width);
                (w, h) = (h, w);
            }
        }
        derivatives[index] = Some(Derivative {
            jpeg: encode(&current, icc.as_deref())?,
            width: w,
            height: h,
        });
    }

    Ok(Processed {
        width,
        height,
        fingerprint: hasher.finalize().to_hex().to_string(),
        derivatives: derivatives.into_iter().flatten().collect(),
    })
}

pub fn render(
    photo: Decoded,
    adjustments: Option<&str>,
    long_edge: Option<u32>,
) -> Result<Rendered, String> {
    let (image, icc) = photo.into_rgb();
    let has_alpha = image.color().has_alpha();
    let adjustments: Option<QuickFixAdjustments> = adjustments
        .map(serde_json::from_str)
        .transpose()
        .map_err(|e| format!("invalid adjustments: {e}"))?;

    let (mut width, mut height) = (image.width(), image.height());
    let (mut pixels, pixel_type) = if has_alpha {
        (image.into_rgba8().into_raw(), PixelType::U8x4)
    } else {
        (image.into_rgb8().into_raw(), PixelType::U8x3)
    };

    if let Some(long_edge) = long_edge {
        let (cropped_w, cropped_h) = match adjustments.as_ref().and_then(|a| a.crop.as_ref()) {
            Some(crop) => {
                let (_, _, w, h) = operations::crop_region(width, height, crop);
                (w, h)
            }
            None => (width, height),
        };
        let scale = long_edge as f64 / cropped_w.max(cropped_h) as f64;
        if scale < 1.0 {
            let side = |value: u32| ((value as f64 * scale).round() as u32).max(1);
            let target = (side(width), side(height));
            pixels = resize_pixels(&pixels, (width, height), target, pixel_type)?;
            (width, height) = target;
        }
    }

    if let Some(adjustments) = adjustments {
        let rgba = if has_alpha {
            pixels
        } else {
            let rgb = RgbImage::from_raw(width, height, pixels).ok_or("unexpected image size")?;
            DynamicImage::ImageRgb8(rgb).into_rgba8().into_raw()
        };
        (pixels, width, height) =
            operations::final_render_tiled(&rgba, width, height, &adjustments, None)?;
        if !has_alpha {
            let rgba = RgbaImage::from_raw(width, height, pixels).ok_or("unexpected image size")?;
            pixels = DynamicImage::ImageRgba8(rgba).into_rgb8().into_raw();
        }
    }
    Ok(Rendered {
        pixels,
        has_alpha,
        width,
        height,
        icc,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn jpeg(width: u32, height: u32) -> Vec<u8> {
        let image = RgbImage::from_fn(width, height, |x, y| {
            image::Rgb([(x % 256) as u8, (y % 256) as u8, 90])
        });
        encode(&image, Some(b"profile")).unwrap()
    }

    #[test]
    fn derivatives_keep_order_profile_and_never_enlarge() {
        let result = process(&jpeg(600, 400), &[100, 300, 2048], 0).unwrap();
        assert_eq!((result.width, result.height), (600, 400));
        let sizes: Vec<_> = result
            .derivatives
            .iter()
            .map(|d| (d.width, d.height))
            .collect();
        assert_eq!(sizes, [(100, 67), (300, 200), (600, 400)]);
        for derivative in &result.derivatives {
            assert_eq!(
                decode(&derivative.jpeg).unwrap().icc.as_deref(),
                Some(&b"profile"[..])
            );
        }
    }

    #[test]
    fn fingerprint_depends_on_pixels_only() {
        let plain = process(&jpeg(64, 64), &[], 0).unwrap().fingerprint;
        let mut commented = jpeg(64, 64);
        // Insert a comment segment after the start marker.
        commented.splice(2..2, [0xFF, 0xFE, 0, 6, b't', b'e', b's', b't']);
        assert_eq!(process(&commented, &[], 0).unwrap().fingerprint, plain);
        assert_ne!(process(&jpeg(64, 65), &[], 0).unwrap().fingerprint, plain);
    }

    #[test]
    fn fingerprint_covers_transparency() {
        let fingerprint = |pixel: [u8; 4]| {
            let mut png = Cursor::new(Vec::new());
            RgbaImage::from_pixel(8, 8, image::Rgba(pixel))
                .write_to(&mut png, image::ImageFormat::Png)
                .unwrap();
            process(&png.into_inner(), &[], 0).unwrap().fingerprint
        };
        // Both look white in a thumbnail.
        assert_ne!(fingerprint([0, 0, 0, 0]), fingerprint([255; 4]));
    }

    #[test]
    fn long_edge_applies_to_the_cropped_photo() {
        let source = jpeg(600, 400);
        let result = render(
            open(&source, 0).unwrap(),
            Some(r#"{"crop":{"aspect_ratio":1.0}}"#),
            Some(200),
        )
        .unwrap();
        assert_eq!((result.width, result.height), (200, 200));
        assert_eq!(result.pixels.len(), 200 * 200 * 3);
    }

    #[test]
    fn transparency_is_kept_in_renders_and_white_in_derivatives() {
        let image = RgbaImage::from_pixel(64, 32, image::Rgba([200, 0, 0, 0]));
        let mut png = Cursor::new(Vec::new());
        image.write_to(&mut png, image::ImageFormat::Png).unwrap();
        let png = png.into_inner();

        for adjustments in [None, Some(r#"{"exposure":{"exposure":0.5}}"#)] {
            let result = render(open(&png, 0).unwrap(), adjustments, Some(32)).unwrap();
            assert!(result.has_alpha);
            assert_eq!(result.pixels.len(), 32 * 16 * 4);
            assert!(result.pixels.as_chunks::<4>().0.iter().all(|px| px[3] == 0));
        }
        let derivative = &process(&png, &[64], 0).unwrap().derivatives[0];
        let thumb = decode(&derivative.jpeg).unwrap().image.into_rgb8();
        assert!(thumb.get_pixel(5, 5).0.iter().all(|value| *value > 250));
    }

    #[test]
    fn photos_are_turned_clockwise() {
        // Only the top left quarter is bright.
        let image = RgbImage::from_fn(600, 400, |x, y| {
            image::Rgb([if x < 300 && y < 200 { 250 } else { 5 }; 3])
        });
        let source = encode(&image, None).unwrap();
        let plain = process(&source, &[], 0).unwrap().fingerprint;
        for (quarters, size, small, bright) in [
            (0, (600, 400), (300, 200), (50, 50)),
            (1, (400, 600), (200, 300), (150, 50)),
            (2, (600, 400), (300, 200), (250, 150)),
            (3, (400, 600), (200, 300), (50, 250)),
        ] {
            let result = process(&source, &[100, 300], quarters).unwrap();
            assert_eq!((result.width, result.height), size);
            assert_eq!(result.fingerprint, plain);
            let large = &result.derivatives[1];
            assert_eq!((large.width, large.height), small);
            let small_width = result.derivatives[0].width;
            assert_eq!(small_width, if quarters % 2 == 1 { 67 } else { 100 });
            let pixels = decode(&large.jpeg).unwrap().image.into_rgb8();
            assert_eq!(pixels.dimensions(), small);
            let (x, y) = bright;
            assert!(pixels.get_pixel(x, y).0[0] > 200);
            assert!(pixels.get_pixel(small.0 - x, small.1 - y).0[0] < 50);

            let export = render(open(&source, quarters).unwrap(), None, None).unwrap();
            assert_eq!((export.width, export.height), size);
            assert!(export.pixels[((y * 2 * size.0 + x * 2) * 3) as usize] > 200);
        }
    }

    #[test]
    fn damaged_files_are_errors() {
        assert!(process(b"not an image", &[64], 0).is_err());
        assert!(render(open(&jpeg(8, 8), 0).unwrap(), Some("{"), None).is_err());
    }
}
