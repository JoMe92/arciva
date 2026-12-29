use crate::film;
use crate::jpeg;
use crate::table;
use crate::turn;
use fast_image_resize::{images::Image, images::ImageRef, PixelType, ResizeOptions, Resizer};
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits, RgbImage, RgbaImage};
use jpeg_encoder::SamplingFactor;
use quickfix_renderer::masks::{self, named_image, Images, MaskShape, Stroke};
use quickfix_renderer::retouch::Retouch;
use quickfix_renderer::{operations, GrainPhoto, GrainSettings, QuickFixAdjustments};
use rayon::prelude::*;
use std::collections::BTreeSet;
use std::io::{BufRead, Cursor, Seek};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};

const DERIVATIVE_QUALITY: u8 = 85;
/// Details are what these parts are for.
const REGION_QUALITY: u8 = 90;
/// Enough for 200 megapixels at 8 bit and 50 megapixels at 16 bit.
const MAX_DECODED_BYTES: u64 = 1024 * 1024 * 1024;
/// Far more than any color profile needs. A small file can contain a huge one.
const MAX_PROFILE_BYTES: usize = 16 * 1024 * 1024;
/// For everything in a PNG file except its pixels.
const MAX_PNG_EXTRA_BYTES: u64 = 64 * 1024 * 1024;
/// More pixels need so much memory that a small computer reads one such photo at a time.
const LARGE_PIXELS: u64 = 60_000_000;
/// A small file can claim any size. The application sets its own limit at the start.
static MAX_PIXELS: AtomicU64 = AtomicU64::new(210_000_000);
/// All images of the edits of a photo together, which are in memory at the same time.
const MAX_NAMED_PIXELS: u64 = 200_000_000;
/// Pixels. The memory and time for sharpening grow with the radius.
const MAX_SHARPEN_RADIUS: f32 = 40.0;
/// The largest place that can be healed at once, which needs 40 bytes for each pixel.
const MAX_HEALED_PIXELS: u64 = 64_000_000;
/// Pixels that strokes and repairs may visit in total. This takes a minute or two, and far
/// less for everything that is drawn by hand.
const MAX_EFFORT: u64 = 20_000_000_000;
/// Long edge of the masks that the renderer draws.
const MASK_EDGE: u32 = 2048;
static LARGE_PHOTO: Mutex<()> = Mutex::new(());

pub fn limit_pixels(pixels: u64) {
    MAX_PIXELS.store(pixels, Ordering::Relaxed);
}

/// Without decoding the pixels.
pub fn dimensions(bytes: &[u8]) -> Result<(u32, u32), String> {
    ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| e.to_string())?
        .into_dimensions()
        .map_err(|e| e.to_string())
}

/// Waits until no other large photo is read. Hold the result while the photo is in memory.
///
/// Not on a thread of `rayon`: while it waits for its own work, it may take on the next
/// photo, which would then wait for itself.
pub fn wait_for_memory(bytes: &[u8]) -> Option<MutexGuard<'static, ()>> {
    let (width, height) = dimensions(bytes).ok()?;
    let is_large = width as u64 * height as u64 > LARGE_PIXELS;
    // There is nothing behind the lock that a panic could have left unfinished.
    is_large.then(|| LARGE_PHOTO.lock().unwrap_or_else(|e| e.into_inner()))
}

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
    pub film: Film,
}

/// Where the finished photo lies on the uncropped one, whose long side is that of the film.
#[derive(Clone, Copy, Default)]
pub struct Film {
    size: (u32, u32),
    left: u32,
    top: u32,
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
    let is_png = reader.format() == Some(ImageFormat::Png);
    limits.max_alloc = Some(if is_png {
        MAX_PNG_EXTRA_BYTES
    } else {
        MAX_DECODED_BYTES
    });
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|e| e.to_string())?;
    let (width, height) = decoder.dimensions();
    // Some formats allow this, but there is nothing to show or to divide by.
    if width == 0 || height == 0 {
        return Err("the photo has no pixels".into());
    }
    let most = MAX_PIXELS.load(Ordering::Relaxed);
    if width as u64 * height as u64 > most {
        return Err(format!(
            "the photo has more than {} megapixels",
            most / 1_000_000
        ));
    }
    // Not every decoder looks at its limit.
    if decoder.total_bytes() > MAX_DECODED_BYTES {
        return Err("the photo needs too much memory".into());
    }
    let icc = decoder.icc_profile().ok().flatten();
    let icc = icc.filter(|profile| profile.len() <= MAX_PROFILE_BYTES);
    let orientation = decoder.orientation().map_err(|e| e.to_string())?;
    let image = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    let image = turn::upright(image, orientation);
    Ok(Decoded { image, icc })
}

/// Decodes to an upright image and turns it clockwise.
pub fn open(bytes: &[u8], quarters: u8) -> Result<Decoded, String> {
    let mut photo = decode(bytes)?;
    photo.image = turn::turned_as_it_is(photo.image, quarters);
    Ok(photo)
}

/// Size after limiting the long edge, without enlarging.
pub fn fit(width: u32, height: u32, long_edge: u32) -> (u32, u32) {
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

pub fn resize(image: &RgbImage, width: u32, height: u32) -> Result<RgbImage, String> {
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

/// With a quality for it, the first derivative is the whole photo as the file has it.
pub fn process(
    bytes: &[u8],
    sizes: &[u32],
    quarters: u8,
    whole: Option<u8>,
) -> Result<Processed, String> {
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
    let whole = whole
        .map(|quality| jpeg::encode(&image, icc.as_deref(), quality, SamplingFactor::F_2_2))
        .transpose()?
        .map(|jpeg| Derivative {
            jpeg,
            width,
            height,
        });

    // From large to small, so each size is made from the previous one.
    let mut order: Vec<usize> = (0..sizes.len()).collect();
    order.sort_by_key(|&index| std::cmp::Reverse(sizes[index]));
    // A small photo looks the same in several sizes, so each picture has all of its places.
    let mut pictures: Vec<(RgbImage, Vec<usize>)> = Vec::with_capacity(sizes.len());
    let mut original = Some(image);
    let mut quarters_left = quarters % 4;
    for index in order {
        let target = fit(width, height, sizes[index]);
        if let Some((_, places)) = pictures
            .last_mut()
            .filter(|(picture, _)| picture.dimensions() == target)
        {
            places.push(index);
            continue;
        }
        let mut picture = match pictures.last() {
            Some((larger, _)) => resize(larger, target.0, target.1)?,
            // Its memory is free again before anything is encoded.
            None => match original.take() {
                Some(image) if image.dimensions() == target => image,
                Some(image) => resize(&image, target.0, target.1)?,
                None => return Err("the photo is missing".into()),
            },
        };
        // Once, and only after the first resize, as there are far fewer pixels then.
        if quarters_left != 0 {
            picture = turn::turned(picture, quarters_left);
            quarters_left = 0;
            if quarters % 2 == 1 {
                (width, height) = (height, width);
            }
        }
        pictures.push((picture, vec![index]));
    }
    // Small pictures are encoded in one piece each, so they share the cores.
    let files = pictures
        .par_iter()
        .map(|(picture, _)| encode(picture, icc.as_deref()))
        .collect::<Result<Vec<_>, String>>()?;
    let mut derivatives: Vec<Option<Derivative>> = sizes.iter().map(|_| None).collect();
    for ((picture, places), jpeg) in pictures.iter().zip(files) {
        for &index in places {
            derivatives[index] = Some(Derivative {
                jpeg: jpeg.clone(),
                width: picture.width(),
                height: picture.height(),
            });
        }
    }

    Ok(Processed {
        width,
        height,
        fingerprint: hasher.finalize().to_hex().to_string(),
        derivatives: whole
            .into_iter()
            .chain(derivatives.into_iter().flatten())
            .collect(),
    })
}

/// Reads adjustments, and keeps values in the limits that the renderer needs.
fn parse(adjustments: &str) -> Result<QuickFixAdjustments, String> {
    let mut adjustments: QuickFixAdjustments =
        serde_json::from_str(adjustments).map_err(|e| format!("invalid adjustments: {e}"))?;
    let layers = adjustments.layers.iter_mut().flatten();
    let look = adjustments.look.as_mut();
    let sharpen = layers
        .filter_map(|layer| layer.adjustments.sharpen.as_mut())
        .chain(look.and_then(|look| look.adjustments.colors.sharpen.as_mut()))
        .chain(adjustments.sharpen.as_mut());
    for settings in sharpen {
        settings.radius = settings.radius.clamp(0.0, MAX_SHARPEN_RADIUS);
    }
    Ok(adjustments)
}

/// The part of a frame that a brush touches between two points, in pixels.
fn brushed(from: &[f32], to: &[f32], radius: f32, (width, height): (u32, u32)) -> [f64; 4] {
    let reach = (radius as f64 * width.max(height) as f64).max(0.5) + 2.0;
    let range = |axis: usize, size: u32| {
        let (a, b) = (from[axis] as f64, to[axis] as f64);
        let limit = |value: f64| value.clamp(0.0, size as f64);
        let size = size as f64;
        (
            limit(a.min(b) * size - reach),
            limit(a.max(b) * size + reach),
        )
    };
    let ((left, right), (top, bottom)) = (range(0, width), range(1, height));
    [left, top, right, bottom]
}

fn pixels_in([left, top, right, bottom]: [f64; 4]) -> u64 {
    ((right - left).max(0.0) * (bottom - top).max(0.0)) as u64
}

/// How many pixels are visited to draw the strokes, and how many lie around all of them.
fn strokes_effort(strokes: &[Stroke], size: (u32, u32)) -> (u64, u64) {
    let join = |a: [f64; 4], b: [f64; 4]| {
        [
            a[0].min(b[0]),
            a[1].min(b[1]),
            a[2].max(b[2]),
            a[3].max(b[3]),
        ]
    };
    let mut visited = 0u64;
    let mut all: Option<[f64; 4]> = None;
    for stroke in strokes {
        let points = stroke.points.as_chunks::<2>().0;
        let mut around: Option<[f64; 4]> = None;
        for (index, from) in points.iter().enumerate() {
            let to = points.get(index + 1).unwrap_or(from);
            let part = brushed(from, to, stroke.radius, size);
            visited = visited.saturating_add(pixels_in(part));
            around = Some(around.map_or(part, |around| join(around, part)));
        }
        if let Some(around) = around {
            visited = visited.saturating_add(pixels_in(around));
            all = Some(all.map_or(around, |all| join(all, around)));
        }
    }
    (visited, all.map_or(0, pixels_in))
}

/// Refuses edits that would keep the computer busy for hours or need all its memory. A few
/// bytes are enough for that, as each point of a line can stand for the whole photo.
fn check_effort(
    adjustments: &QuickFixAdjustments,
    (width, height): (u32, u32),
) -> Result<(), String> {
    let mut effort = 0u64;
    for step in adjustments.retouch.iter().flatten() {
        effort = effort.saturating_add(match step {
            Retouch::Clone(repair) => {
                let (visited, around) = strokes_effort(&repair.strokes, (width, height));
                visited.saturating_add(around * 4)
            }
            Retouch::Heal(repair) => {
                let (visited, around) = strokes_effort(&repair.strokes, (width, height));
                if around > MAX_HEALED_PIXELS {
                    return Err("the healed place is too large".into());
                }
                visited.saturating_add(around * 30)
            }
            Retouch::Patch { rect, .. } => {
                let share = |start: f32, length: f32| {
                    let end = (start + length).clamp(0.0, 1.0);
                    (end - start.clamp(0.0, 1.0)).max(0.0) as f64
                };
                let part = share(rect[0], rect[2]) * share(rect[1], rect[3]);
                (part * width as f64 * height as f64 * 8.0) as u64
            }
        });
    }
    // Masks of small photos are enlarged to this size.
    let scale = MASK_EDGE as f64 / width.max(height).max(1) as f64;
    let side = |value: u32| ((value as f64 * scale).round() as u32).max(1);
    let mask_size = (side(width), side(height));
    let layers = adjustments.layers.iter().flatten();
    for part in layers.flat_map(|layer| &layer.mask) {
        if let MaskShape::Brush { strokes } = &part.shape {
            effort = effort.saturating_add(strokes_effort(strokes, mask_size).0);
        }
    }
    if effort > MAX_EFFORT {
        return Err("the edits take too long".into());
    }
    Ok(())
}

/// The PNG files in `folder` that the adjustments refer to.
fn named_images(
    adjustments: &QuickFixAdjustments,
    folder: Option<&Path>,
) -> Result<Images, String> {
    let names: BTreeSet<&str> = adjustments.image_names().into_iter().collect();
    let mut pixels = 0;
    let load = |name: &str| {
        // Nothing but a name, so that it cannot lead out of the folder.
        if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric()) {
            return Err("invalid name of an image".to_string());
        }
        let path = folder
            .ok_or("the images of the adjustments are missing")?
            .join(format!("{name}.png"));
        let bytes = std::fs::read(path).map_err(|e| format!("image {name}: {e}"))?;
        // Known from the start of the file, before the image needs memory.
        let (width, height) = dimensions(&bytes)?;
        pixels += width as u64 * height as u64;
        if pixels > MAX_NAMED_PIXELS {
            return Err("the edits have too many images".into());
        }
        let image = decode(&bytes)?.image.into_rgba8();
        let (width, height) = image.dimensions();
        let image = named_image(width, height, image.into_raw()).ok_or("unexpected image size")?;
        Ok((name.to_string(), image))
    };
    names.into_iter().map(load).collect()
}

/// `images` is the folder with the images that the adjustments refer to.
pub fn render(
    photo: Decoded,
    adjustments: Option<&str>,
    long_edge: Option<u32>,
    images: Option<&Path>,
) -> Result<Rendered, String> {
    let (mut image, mut icc) = photo.into_rgb();
    if let Some(film) = film::of_edits(adjustments)? {
        image = film.develop(image);
        icc = icc.filter(|_| film.keeps_profile());
    }
    let has_alpha = image.color().has_alpha();
    let tables = table::in_edits(adjustments)?;
    let adjustments = adjustments.map(parse).transpose()?;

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

    let mut film = Film {
        size: (width, height),
        ..Default::default()
    };
    if let Some(adjustments) = adjustments {
        check_effort(&adjustments, (width, height))?;
        if let Some(crop) = &adjustments.crop {
            (film.left, film.top, ..) = operations::crop_region(width, height, crop);
        }
        let rgba = if has_alpha {
            pixels
        } else {
            let rgb = RgbImage::from_raw(width, height, pixels).ok_or("unexpected image size")?;
            DynamicImage::ImageRgb8(rgb).into_rgba8().into_raw()
        };
        let images = named_images(&adjustments, images)?;
        (pixels, width, height) = operations::final_render_with_images(
            &rgba,
            width,
            height,
            &adjustments,
            tables.for_renderer(),
            &images,
        )?;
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
        film,
    })
}

/// How much the first layer of the adjustments covers each pixel of the photo, from 0 to
/// 255: `(width, height, mask)`.
pub fn layer_mask(
    photo: Decoded,
    adjustments: &str,
    images: Option<&Path>,
) -> Result<(u32, u32, Vec<u8>), String> {
    let adjustments = parse(adjustments)?;
    let mut pipeline = operations::PreviewPipeline::default();
    for (name, image) in named_images(&adjustments, images)? {
        pipeline.set_image(&name, image.as_ref().clone());
    }
    let rgba = photo.into_rgb().0.into_rgba8();
    let (width, height) = rgba.dimensions();
    check_effort(&adjustments, (width, height))?;
    let (mask, width, height) =
        pipeline.layer_mask(rgba.as_raw(), width, height, &adjustments, 0)?;
    Ok((width, height, mask))
}

/// Moves the edge of a mask with the size of the photo to the edges in the photo, by up
/// to `radius` pixels.
pub fn refine_mask(photo: Decoded, mask: &[u8], radius: usize) -> Result<Vec<u8>, String> {
    let rgba = photo.into_rgb().0.into_rgba8();
    let (width, height) = (rgba.width() as usize, rgba.height() as usize);
    if mask.len() != width * height {
        return Err("the mask has another size than the photo".into());
    }
    Ok(masks::refine(rgba.as_raw(), mask, width, height, radius))
}

/// A finished photo of which parts are needed.
pub struct Finished {
    image: RgbImage,
    icc: Option<Vec<u8>>,
    film: Film,
}

impl Finished {
    pub fn new(
        photo: Decoded,
        adjustments: Option<&str>,
        images: Option<&Path>,
    ) -> Result<Self, String> {
        let photo = render(photo, adjustments, None, images)?;
        let size = "unexpected image size";
        let image = if photo.has_alpha {
            let rgba = RgbaImage::from_raw(photo.width, photo.height, photo.pixels);
            flatten(DynamicImage::ImageRgba8(rgba.ok_or(size)?))
        } else {
            RgbImage::from_raw(photo.width, photo.height, photo.pixels).ok_or(size)?
        };
        Ok(Self {
            image,
            icc: photo.icc,
            film: photo.film,
        })
    }

    pub fn dimensions(&self) -> (u32, u32) {
        self.image.dimensions()
    }

    /// The part `[x, y, width, height]`, given as fractions of the photo, as a JPEG in
    /// which the whole photo would be `photo_width` wide. It is never enlarged.
    ///
    /// `grain` is that of a film, for a photo that was finished without it. As the last
    /// step, it needs nothing but the pixels it lies on.
    pub fn region(
        &self,
        part: [f64; 4],
        photo_width: u32,
        grain: Option<&str>,
    ) -> Result<Vec<u8>, String> {
        let region = Region::new(self.dimensions(), part, photo_width)?;
        if let Some(grain) = grain {
            let bounds = region.bounds(self.dimensions());
            let cut = self.with_grain(grain, bounds)?;
            region.encode(&cut, self.icc.as_deref(), bounds[0], bounds[1])
        } else {
            region.encode(&self.image, self.icc.as_deref(), 0, 0)
        }
    }

    /// The pixels `[left, top, width, height]` with the grain that the whole photo has there.
    fn with_grain(&self, grain: &str, part: [u32; 4]) -> Result<RgbImage, String> {
        let [left, top, width, height] = part;
        let grain: GrainSettings =
            serde_json::from_str(grain).map_err(|e| format!("invalid grain: {e}"))?;
        let adjustments = QuickFixAdjustments {
            grain: Some(GrainSettings {
                photo: Some(GrainPhoto {
                    width: self.film.size.0 as f64,
                    height: self.film.size.1 as f64,
                    x: (self.film.left + left) as f64,
                    y: (self.film.top + top) as f64,
                }),
                ..grain
            }),
            ..Default::default()
        };
        let cut = image::imageops::crop_imm(&self.image, left, top, width, height).to_image();
        let rgba = DynamicImage::ImageRgb8(cut).into_rgba8();
        let (pixels, ..) = operations::final_render_with_images(
            rgba.as_raw(),
            width,
            height,
            &adjustments,
            None,
            &Default::default(),
        )?;
        let rgba = RgbaImage::from_raw(width, height, pixels).ok_or("unexpected image size")?;
        Ok(DynamicImage::ImageRgba8(rgba).into_rgb8())
    }
}

/// Only accept edits known to give the same pixels on a part as on the whole
/// photo. The backend includes the neutral controls of each active tool.
fn local_edits(json: &str) -> bool {
    let Ok(serde_json::Value::Object(tools)) = serde_json::from_str(json) else {
        return false;
    };
    tools.iter().all(|(tool, settings)| {
        let Some(fields) = settings.as_object() else {
            return false;
        };
        match tool.as_str() {
            "crop" => fields.iter().all(|(key, value)| match key.as_str() {
                "rect" => value.is_null(),
                "aspect_ratio" | "rotation" => value.as_f64() == Some(0.0),
                _ => false,
            }),
            "exposure" => fields.iter().all(|(key, value)| match key.as_str() {
                // Exposure is a per-channel lookup table for every value of
                // schemas_edits.Amount. It has no spatial or image-wide inputs.
                "exposure" => value
                    .as_f64()
                    .is_some_and(|v| (-1000.0..=1000.0).contains(&v)),
                "contrast" => value.as_f64() == Some(1.0),
                "highlights" | "shadows" | "whites" | "blacks" | "brightness" => {
                    value.as_f64() == Some(0.0)
                }
                _ => false,
            }),
            _ => false,
        }
    })
}

pub fn jpeg_region(
    input: impl BufRead + Seek,
    edits: Option<&str>,
    quarters: u8,
    part: [f64; 4],
    photo_width: u32,
) -> Option<Vec<u8>> {
    if quarters != 0 || edits.is_some_and(|json| !local_edits(json)) {
        return None;
    }
    let jpeg = jpeg::Scanlines::open(input)?;
    let region = Region::for_jpeg(jpeg.size, part, photo_width)?;
    region.encode_scanlines(jpeg, edits)
}

/// A short-lived reader for an immutable original. One owner serialises the
/// scan position. If the read fails, never reuse partially decoded rows.
pub struct JpegWindow {
    source: std::path::PathBuf,
    bytes: usize,
    reader: Option<jpeg::Window<jpeg::Buffered<std::fs::File>>>,
}

impl JpegWindow {
    pub fn new(source: std::path::PathBuf, bytes: usize) -> Self {
        Self {
            source,
            bytes: bytes.min(72 * 1024 * 1024),
            reader: None,
        }
    }

    fn open(&self) -> Option<jpeg::Window<jpeg::Buffered<std::fs::File>>> {
        let file = std::fs::File::open(&self.source).ok()?;
        let input = jpeg::Buffered(std::io::BufReader::with_capacity(128 * 1024, file));
        Some(jpeg::Window::new(jpeg::Scanlines::open(input)?, self.bytes))
    }

    /// Return the JPEG and whether reaching these rows needed a new scan.
    pub fn region(
        &mut self,
        edits: Option<&str>,
        part: [f64; 4],
        width: u32,
    ) -> Option<(Vec<u8>, bool)> {
        if edits.is_some_and(|json| !local_edits(json)) {
            return None;
        }
        let fresh = self.reader.is_none();
        let mut reader = match self.reader.take() {
            Some(reader) => reader,
            None => self.open()?,
        };
        let size = reader.jpeg.size;
        let region = Region::for_jpeg(size, part, width)?;
        let bounds @ [x, y, _, h] = region.bounds(size);
        let backwards = reader.passed(y);
        if backwards {
            drop(reader);
            reader = self.open()?;
            if reader.jpeg.size != size {
                return None;
            }
        }
        if !reader.fits(h) {
            // A tall viewport still fits the ordinary bounded region path.
            if !fresh && !backwards {
                drop(reader);
                reader = self.open()?;
                if reader.jpeg.size != size {
                    return None;
                }
            }
            return Some((region.encode_scanlines(reader.jpeg, edits)?, true));
        }
        let pixels = reader.read(bounds, backwards)?;
        self.reader = Some(reader);
        Some((
            region.encode_pixels(pixels, edits, x, y)?,
            fresh || backwards,
        ))
    }
}

/// Keep the same fractional crop and filtering for the whole photo, film grain
/// and a part read from the JPEG.
struct Region {
    left: f64,
    top: f64,
    width: f64,
    height: f64,
    scale: f64,
}

impl Region {
    fn for_jpeg(size: (u32, u32), part: [f64; 4], photo_width: u32) -> Option<Self> {
        let (width, height) = size;
        let pixels = u64::from(width) * u64::from(height);
        if pixels <= LARGE_PIXELS
            || pixels > MAX_PIXELS.load(Ordering::Relaxed)
            || pixels * 3 > MAX_DECODED_BYTES
            || photo_width != width
        {
            return None;
        }
        let region = Self::new(size, part, photo_width).ok()?;
        // Enough for 4K with a 20% margin on all sides. For larger areas the
        // working buffers of the edit itself can already rival a whole photo.
        let [_, _, w, h] = region.bounds(size);
        (u64::from(w) * u64::from(h) <= 18_000_000).then_some(region)
    }

    fn encode_scanlines(
        &self,
        jpeg: jpeg::Scanlines<impl BufRead + Seek>,
        edits: Option<&str>,
    ) -> Option<Vec<u8>> {
        let bounds @ [x, y, ..] = self.bounds(jpeg.size);
        self.encode_pixels(jpeg.read(bounds)?, edits, x, y)
    }

    fn encode_pixels(
        &self,
        pixels: RgbImage,
        edits: Option<&str>,
        x: u32,
        y: u32,
    ) -> Option<Vec<u8>> {
        let photo = Decoded {
            image: pixels.into(),
            icc: None,
        };
        let finished = Finished::new(photo, edits, None).ok()?;
        self.encode(&finished.image, finished.icc.as_deref(), x, y)
            .ok()
    }

    fn new((width, height): (u32, u32), part: [f64; 4], photo_width: u32) -> Result<Self, String> {
        let [x, y, w, h] = part;
        if !part.iter().all(|value| value.is_finite()) || w <= 0.0 || h <= 0.0 {
            return Err("invalid part".into());
        }
        // Not rounded to pixels, so that the part lies exactly on the preview.
        let clamp = |start: f64, length: f64, size: u32| {
            let from = start.clamp(0.0, 1.0) * size as f64;
            let to = (start + length).clamp(0.0, 1.0) * size as f64;
            (from, to - from)
        };
        let (left, part_width) = clamp(x, w, width);
        let (top, part_height) = clamp(y, h, height);
        if part_width < 1.0 || part_height < 1.0 {
            return Err("the part is outside of the photo".into());
        }
        let scale = (photo_width as f64 / width as f64).min(1.0);
        Ok(Self {
            left,
            top,
            width: part_width,
            height: part_height,
            scale,
        })
    }

    /// The Lanczos filter also reads pixels around the part.
    fn bounds(&self, (width, height): (u32, u32)) -> [u32; 4] {
        let around = (3.0 / self.scale).ceil() + 1.0;
        let start = |value: f64| (value - around).max(0.0) as u32;
        let end = |value: f64, size: u32| ((value + around).ceil() as u32).min(size);
        let (x, y) = (start(self.left), start(self.top));
        let right = end(self.left + self.width, width);
        let bottom = end(self.top + self.height, height);
        [x, y, right - x, bottom - y]
    }

    fn encode(
        &self,
        source: &RgbImage,
        icc: Option<&[u8]>,
        x: u32,
        y: u32,
    ) -> Result<Vec<u8>, String> {
        let left = self.left - x as f64;
        let top = self.top - y as f64;
        let side = |value: f64| ((value * self.scale).round() as u32).max(1);
        let (to_width, to_height) = (side(self.width), side(self.height));
        let source = ImageRef::new(
            source.width(),
            source.height(),
            source.as_raw(),
            PixelType::U8x3,
        )
        .map_err(|e| e.to_string())?;
        let mut target = Image::new(to_width, to_height, PixelType::U8x3);
        let options = ResizeOptions::new().crop(left, top, self.width, self.height);
        Resizer::new()
            .resize(&source, &mut target, &options)
            .map_err(|e| e.to_string())?;
        let image = RgbImage::from_raw(to_width, to_height, target.into_vec())
            .ok_or("unexpected image size")?;
        jpeg::encode(&image, icc, REGION_QUALITY, SamplingFactor::F_2_2)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ExtendedColorType, ImageEncoder};
    use jpeg_encoder::{ColorType, Encoder};

    // As sent by lookup_tables.for_renderer, including default settings.
    fn exposure(amount: f64) -> String {
        serde_json::json!({
            "crop": {"aspect_ratio": 0.0, "rotation": 0.0},
            "exposure": {"exposure": amount, "contrast": 1.0, "highlights": 0.0,
                "shadows": 0.0, "whites": 0.0, "blacks": 0.0, "brightness": 0.0}
        })
        .to_string()
    }

    #[test]
    fn jpeg_region_requires_a_small_part_of_a_large_photo_at_original_scale() {
        let size = (8640, 11520);
        let part = [0.2, 0.3, 0.2, 0.15];
        assert!(Region::for_jpeg(size, part, 8640).is_some());
        for width in [4320, 8639, 8641, 11520] {
            assert!(Region::for_jpeg(size, part, width).is_none());
        }
        assert!(Region::for_jpeg((10000, 6000), part, 10000).is_none());
        assert!(Region::for_jpeg((65535, 65535), part, 65535).is_none());
        assert!(Region::for_jpeg(size, [0.0, 0.0, 1.0, 1.0], 8640).is_none());
        assert!(Region::for_jpeg(size, [f64::NAN, 0.0, 0.1, 0.1], 8640).is_none());
    }

    #[test]
    fn jpeg_region_accepts_only_verified_edits() {
        assert!(local_edits("{}"));
        assert!(local_edits(
            r#"{"exposure":{"exposure":0.3},"crop":{"rect":null}}"#
        ));
        for edits in [
            "{",
            r#"{"exposure":{"exposure":-1001}}"#,
            r#"{"exposure":{"exposure":1001}}"#,
            r#"{"exposure":{"exposure":"0.3"}}"#,
            r#"{"exposure":{"exposure":0.3,"shadows":0.1}}"#,
            r#"{"exposure":{"contrast":0.0}}"#,
            r#"{"exposure":{"unknown":0}}"#,
            r#"{"crop":{"aspect_ratio":1}}"#,
            r#"{"crop":{"rect":{"x":0.1}}}"#,
            r#"{"crop":{"rotation":1}}"#,
            r#"{"layers":[]}"#,
            r#"{"retouch":[]}"#,
            r#"{"grain":{"amount":0.3}}"#,
            r#"{"sharpen":{"radius":1}}"#,
            r#"{"film":{}}"#,
        ] {
            assert!(!local_edits(edits), "{edits}");
        }
    }

    #[test]
    fn jpeg_regions_match_the_finished_photo_byte_for_byte() {
        // Odd dimensions, strong colour changes, and block boundaries inside the part.
        let (w, h) = (317, 235);
        let image = RgbImage::from_fn(w, h, |x, y| {
            image::Rgb([(x * y) as u8, (x * 53 + y) as u8, (y * 17 + x) as u8])
        });
        for (sampling, restart) in [
            (SamplingFactor::F_1_1, 0),
            (SamplingFactor::F_2_1, 0),
            (SamplingFactor::F_2_2, 0),
            (SamplingFactor::F_2_2, 40),
        ] {
            let mut source = Vec::new();
            let mut encoder = Encoder::new(&mut source, 94);
            encoder.set_sampling_factor(sampling);
            encoder.set_restart_interval(restart);
            encoder
                .encode(&image, w as u16, h as u16, ColorType::Rgb)
                .unwrap();
            for amount in [
                None,
                Some(-1000.0),
                Some(-0.5),
                Some(0.0),
                Some(0.3),
                Some(0.7),
                Some(1000.0),
            ] {
                let edits = amount.map(exposure);
                let edits = edits.as_deref();
                assert!(edits.is_none_or(local_edits));
                let full = Finished::new(open(&source, 0).unwrap(), edits, None).unwrap();
                let open_window = || {
                    jpeg::Window::new(
                        jpeg::Scanlines::open(Cursor::new(&source)).unwrap(),
                        w as usize * 3 * (h as usize / 2),
                    )
                };
                let mut window = open_window();
                for part in [
                    [0.0, 0.0, 0.24, 0.2],
                    [0.42, 0.0, 0.24, 0.2],
                    [0.42, 0.1, 0.24, 0.2],
                    [0.167, 0.395, 0.267, 0.332],
                    [0.8, 0.71, 0.2, 0.29],
                    [0.17, 0.9, 0.4, 0.2],
                    [
                        51.0 / w as f64,
                        81.0 / h as f64,
                        80.0 / w as f64,
                        63.0 / h as f64,
                    ],
                ] {
                    let mut input = Cursor::new(&source);
                    let jpeg = jpeg::Scanlines::open(&mut input).unwrap();
                    let region = Region::new(jpeg.size, part, w).unwrap();
                    let actual = region.encode_scanlines(jpeg, edits).unwrap();
                    if part[1] == 0.0 {
                        assert!(input.position() < source.len() as u64 / 2);
                    }
                    let expected = full.region(part, w, None).unwrap();
                    let bounds @ [x, y, ..] = region.bounds((w, h));
                    let rewind = window.passed(y);
                    if rewind {
                        assert!(window.read(bounds, false).is_none());
                        window = open_window();
                    }
                    let pixels = window.read(bounds, rewind).unwrap();
                    let cached = region.encode_pixels(pixels, edits, x, y).unwrap();
                    assert!(
                        cached == expected,
                        "window {sampling:?}, {restart}, {edits:?}, {part:?}"
                    );
                    assert!(
                        actual == expected,
                        "{sampling:?}, {restart}, {edits:?}, {part:?}"
                    );
                }
            }
        }
    }

    fn jpeg(width: u32, height: u32) -> Vec<u8> {
        let image = RgbImage::from_fn(width, height, |x, y| {
            image::Rgb([(x % 256) as u8, (y % 256) as u8, 90])
        });
        encode(&image, Some(b"profile")).unwrap()
    }

    #[test]
    fn each_size_is_there_even_if_the_photo_is_smaller() {
        let sizes = |quarters, wanted: &[u32]| -> Vec<(u32, u32)> {
            let photo = process(&jpeg(60, 40), wanted, quarters, None).unwrap();
            let check = |d: &Derivative| {
                assert_eq!(dimensions(&d.jpeg).unwrap(), (d.width, d.height));
                (d.width, d.height)
            };
            photo.derivatives.iter().map(check).collect()
        };
        assert_eq!(
            sizes(0, &[30, 100, 60, 200]),
            [(30, 20), (60, 40), (60, 40), (60, 40)]
        );
        assert_eq!(sizes(1, &[30, 100, 200]), [(20, 30), (40, 60), (40, 60)]);
        assert_eq!(sizes(2, &[]), []);
    }

    #[test]
    fn photos_without_pixels_are_refused() {
        for file in ["P6 0 0 255\n", "P6 0 5 255\n", "P5 5 0 255\n"] {
            let error = process(file.as_bytes(), &[100], 0, Some(90)).err();
            assert!(error.is_some(), "{file}");
        }
    }

    #[test]
    fn sharpening_with_a_huge_radius_needs_little_memory() {
        let photo = || decode(&jpeg(40, 30)).unwrap();
        let sharpen = r#"{"amount": 1, "radius": 1e30, "threshold": 0}"#;
        for edits in [
            format!(r#"{{"sharpen": {sharpen}}}"#),
            format!(r#"{{"layers": [{{"adjustments": {{"sharpen": {sharpen}}}}}]}}"#),
        ] {
            let done = render(photo(), Some(&edits), None, None).unwrap();
            assert_eq!((done.width, done.height), (40, 30));
        }
    }

    #[test]
    fn the_images_of_edits_are_counted_before_they_are_read() {
        let folder = std::env::temp_dir().join(format!("arciva-masks-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        // Only the start of a file, which claims 20,000 x 20,000 pixels.
        std::fs::write(folder.join("a.png"), claiming_png()).unwrap();
        let edits = r#"{"layers": [{"mask": [{"type": "image", "image": "a"}]}]}"#;
        let photo = decode(&jpeg(40, 30)).unwrap();
        let error = render(photo, Some(edits), None, Some(&folder))
            .err()
            .unwrap();
        std::fs::remove_dir_all(&folder).unwrap();
        assert!(error.contains("too many images"), "{error}");
    }

    #[test]
    fn edits_have_a_limit_for_time_and_memory() {
        let check = |json: String, size| check_effort(&parse(&json).unwrap(), size);
        let step = |kind: &str, points: &str, radius: f32| {
            format!(
                r#"{{"retouch":[{{"type":"{kind}","offset":[0.1,0.1],
                "strokes":[{{"points":[{points}],"radius":{radius}}}]}}]}}"#
            )
        };
        let mask = |points: &str, radius: f32| {
            format!(
                r#"{{"layers":[{{"mask":[{{"type":"brush",
                "strokes":[{{"points":[{points}],"radius":{radius}}}]}}]}}]}}"#
            )
        };
        let long = vec!["0,0,1,1"; 5000].join(",");
        let large = (17_000, 12_000);
        assert!(check(step("heal", "0.5,0.5", 1.0), large).is_err());
        assert!(check(step("clone", &long, 1.0), (6000, 4000)).is_err());
        assert!(check(mask(&long, 1.0), (6000, 4000)).is_err());

        // What somebody draws by hand is far below.
        let line: Vec<String> = (0..2000)
            .map(|i| format!("{},0.5", i as f32 / 2e3))
            .collect();
        let line = line.join(",");
        for size in [(9500, 6300), large] {
            assert!(check(step("heal", "0.5,0.5", 0.05), size).is_ok());
            assert!(check(step("clone", &line, 0.02), size).is_ok());
            assert!(check(mask(&line, 0.1), size).is_ok());
        }
        // A wire across the whole photo.
        assert!(check(step("heal", "0,0,1,1", 0.002), (9500, 6300)).is_ok());
    }

    #[test]
    fn huge_edits_are_refused_before_they_are_rendered() {
        let points = vec!["0,0,1,1"; 5000].join(",");
        let edits = format!(
            r#"{{"layers":[{{"mask":[{{"type":"brush",
            "strokes":[{{"points":[{points}],"radius":1}}]}}]}}]}}"#
        );
        let photo = || open(&jpeg(2048, 1536), 0).unwrap();
        assert!(render(photo(), Some(&edits), None, None).is_err());
        assert!(layer_mask(photo(), &edits, None).is_err());
    }

    #[test]
    fn pixels_and_profiles_have_a_limit_for_memory() {
        use image::codecs::png::PngEncoder;
        use image::ImageEncoder;
        let png = |profile: usize| {
            let mut bytes = Vec::new();
            let mut encoder = PngEncoder::new(&mut bytes);
            encoder.set_icc_profile(vec![0; profile]).unwrap();
            let pixels = [0; 4 * 4 * 8];
            encoder
                .write_image(&pixels, 4, 4, image::ExtendedColorType::Rgba16)
                .unwrap();
            bytes
        };
        assert_eq!(decode(&png(3000)).unwrap().icc.unwrap().len(), 3000);
        assert!(decode(&png(MAX_PROFILE_BYTES + 1)).unwrap().icc.is_none());

        // 200 megapixels with 8 bytes each. The pixels themselves are missing.
        let mut deep = png(10);
        deep[16..20].copy_from_slice(&20_000u32.to_be_bytes());
        deep[20..24].copy_from_slice(&10_000u32.to_be_bytes());
        let mut crc = !0u32;
        for byte in &deep[12..29] {
            crc ^= *byte as u32;
            for _ in 0..8 {
                crc = (crc >> 1) ^ (0xEDB8_8320 & (crc & 1).wrapping_neg());
            }
        }
        deep[29..33].copy_from_slice(&(!crc).to_be_bytes());
        let error = decode(&deep).err().unwrap();
        assert!(error.contains("too much memory"), "{error}");
    }

    fn claiming_png() -> Vec<u8> {
        let mut png = Vec::new();
        image::codecs::png::PngEncoder::new(&mut png)
            .write_image(&[0; 3], 1, 1, ExtendedColorType::Rgb8)
            .unwrap();
        let side = 20_000u32.to_be_bytes();
        png[16..20].copy_from_slice(&side);
        png[20..24].copy_from_slice(&side);
        let mut checksum = flate2::Crc::new();
        checksum.update(&png[12..29]);
        png[29..33].copy_from_slice(&checksum.sum().to_be_bytes());
        png
    }

    #[test]
    fn small_files_cannot_claim_many_pixels() {
        let png = claiming_png();
        let error = process(&png, &[100], 0, None).err().unwrap();
        assert_eq!(error, "the photo has more than 210 megapixels");
        assert!(wait_for_memory(&png).is_some());
        assert!(wait_for_memory(&jpeg(10, 10)).is_none());
    }

    #[test]
    fn derivatives_keep_order_profile_and_never_enlarge() {
        let result = process(&jpeg(600, 400), &[100, 300, 2048], 0, None).unwrap();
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
    fn mask_of_a_layer_covers_what_it_says() {
        let photo = || decode(&jpeg(100, 50)).unwrap();
        let layer = r#"{"layers": [{"id": "a", "mask": [
            {"type": "linear", "from": [0.4, 0.5], "to": [0.6, 0.5]}]}]}"#;
        let (width, height, mask) = layer_mask(photo(), layer, None).unwrap();
        assert_eq!((width, height, mask.len()), (100, 50, 5000));
        assert_eq!((mask[10], mask[90]), (255, 0));
        assert!(layer_mask(photo(), "{}", None).is_err());
    }

    #[test]
    fn refined_mask_follows_the_edge_in_the_photo() {
        let image = RgbImage::from_fn(100, 60, |x, _| {
            image::Rgb([if x < 50 { 20 } else { 230 }; 3])
        });
        let photo = || decode(&encode(&image, None).unwrap()).unwrap();
        // Six pixels beside the edge.
        let rough: Vec<u8> = (0..6000)
            .map(|i| if i % 100 < 56 { 255 } else { 0 })
            .collect();
        let exact = refine_mask(photo(), &rough, 12).unwrap();
        let row = &exact[3000..3100];
        // It falls at the edge of the photo, and ends softly where it was drawn.
        assert!(row[49] > 200 && row[49] - row[50] > 80, "{row:?}");
        assert!(row[62] < 60 && row[70] == 0, "{row:?}");
        assert!(refine_mask(photo(), &rough[1..], 12).is_err());
    }

    #[test]
    fn fingerprint_depends_on_pixels_only() {
        let plain = process(&jpeg(64, 64), &[], 0, None).unwrap().fingerprint;
        let mut commented = jpeg(64, 64);
        // Insert a comment segment after the start marker.
        commented.splice(2..2, [0xFF, 0xFE, 0, 6, b't', b'e', b's', b't']);
        assert_eq!(
            process(&commented, &[], 0, None).unwrap().fingerprint,
            plain
        );
        assert_ne!(
            process(&jpeg(64, 65), &[], 0, None).unwrap().fingerprint,
            plain
        );
    }

    #[test]
    fn fingerprint_covers_transparency() {
        let fingerprint = |pixel: [u8; 4]| {
            let mut png = Cursor::new(Vec::new());
            RgbaImage::from_pixel(8, 8, image::Rgba(pixel))
                .write_to(&mut png, image::ImageFormat::Png)
                .unwrap();
            process(&png.into_inner(), &[], 0, None)
                .unwrap()
                .fingerprint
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
            None,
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
            let result = render(open(&png, 0).unwrap(), adjustments, Some(32), None).unwrap();
            assert!(result.has_alpha);
            assert_eq!(result.pixels.len(), 32 * 16 * 4);
            assert!(result.pixels.as_chunks::<4>().0.iter().all(|px| px[3] == 0));
        }
        let derivative = &process(&png, &[64], 0, None).unwrap().derivatives[0];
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
        let plain = process(&source, &[], 0, None).unwrap().fingerprint;
        for (quarters, size, small, bright) in [
            (0, (600, 400), (300, 200), (50, 50)),
            (1, (400, 600), (200, 300), (150, 50)),
            (2, (600, 400), (300, 200), (250, 150)),
            (3, (400, 600), (200, 300), (50, 250)),
        ] {
            let result = process(&source, &[100, 300], quarters, None).unwrap();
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

            let export = render(open(&source, quarters).unwrap(), None, None, None).unwrap();
            assert_eq!((export.width, export.height), size);
            assert!(export.pixels[((y * 2 * size.0 + x * 2) * 3) as usize] > 200);
        }
    }

    #[test]
    fn grain_of_a_region_is_that_of_the_whole_photo() {
        let image = RgbImage::from_fn(900, 600, |x, y| {
            image::Rgb([(x * 255 / 900) as u8, (y * 255 / 600) as u8, 120])
        });
        let source = encode(&image, None).unwrap();
        let grain = r#"{"amount":0.8,"size":"medium","profile":"neg-lowlight-800","seed":7}"#;
        // Cropped and slightly turned: the grain lies on the uncropped photo.
        let crop = r#""crop":{"rotation":2,"rect":{"x":0.13,"y":0.21,"width":0.7,"height":0.6}}"#;
        let finished =
            |edits: String| Finished::new(open(&source, 0).unwrap(), Some(&edits), None).unwrap();
        let whole = finished(format!("{{{crop},\"grain\":{grain}}}"));
        let plain = finished(format!("{{{crop}}}"));
        for (part, width) in [
            ([0.0, 0.0, 1.0, 1.0], 630),
            ([0.33, 0.27, 0.31, 0.4], 630),
            ([0.33, 0.27, 0.31, 0.4], 400),
            ([0.9, 0.9, 0.3, 0.3], 630),
        ] {
            let expected = whole.region(part, width, None).unwrap();
            let furthest = |grain| {
                let pixels = |jpeg: &[u8]| decode(jpeg).unwrap().image.into_rgb8().into_raw();
                let found = pixels(&plain.region(part, width, grain).unwrap());
                let pairs = pixels(&expected).into_iter().zip(found);
                pairs.map(|(a, b)| a.abs_diff(b)).max().unwrap()
            };
            // The place in the cut is rounded in another way than that in the photo.
            assert!(furthest(Some(grain)) <= 3);
            // Weakest in the smallest picture, where a pixel is the mean of several grains.
            assert!(furthest(None) > 12);
        }
        assert!(plain.region([0.0, 0.0, 1.0, 1.0], 630, Some("{")).is_err());
    }

    #[test]
    fn regions_show_their_part_of_the_photo() {
        // Four quarters of different brightness.
        let image = RgbImage::from_fn(1200, 800, |x, y| {
            image::Rgb([(x / 600 * 60 + y / 400 * 120 + 30) as u8; 3])
        });
        let source = encode(&image, Some(b"profile")).unwrap();
        let photo = Finished::new(open(&source, 0).unwrap(), None, None).unwrap();
        assert_eq!(photo.dimensions(), (1200, 800));
        let part = |part, width| {
            let decoded = decode(&photo.region(part, width, None).unwrap()).unwrap();
            assert_eq!(decoded.icc.as_deref(), Some(&b"profile"[..]));
            decoded.image.into_rgb8()
        };
        for (at, value) in [([0.05, 0.1], 30), ([0.55, 0.1], 90), ([0.55, 0.6], 210)] {
            let region = part([at[0], at[1], 0.4, 0.3], 600);
            assert_eq!(region.dimensions(), (240, 120));
            assert!(region.pixels().all(|px| px.0[0].abs_diff(value) < 5));
        }
        // Never enlarged, and only as far as there is a photo.
        assert_eq!(part([0.5, 0.5, 0.25, 0.25], 9000).dimensions(), (300, 200));
        assert_eq!(part([0.9, -0.1, 0.5, 0.2], 1200).dimensions(), (120, 80));
        assert!(photo.region([1.2, 0.0, 0.1, 0.1], 600, None).is_err());
        assert!(photo.region([0.0, 0.0, f64::NAN, 0.1], 600, None).is_err());

        let turned = Finished::new(open(&source, 1).unwrap(), None, None).unwrap();
        assert_eq!(turned.dimensions(), (800, 1200));
        let cropped = r#"{"crop":{"aspect_ratio":1.0},"exposure":{"exposure":0.5}}"#;
        let cropped = Finished::new(open(&source, 0).unwrap(), Some(cropped), None).unwrap();
        assert_eq!(cropped.dimensions(), (800, 800));
    }

    #[test]
    fn layers_use_their_images() {
        let folder = std::env::temp_dir().join(format!("arciva-images-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let mask = image::GrayImage::from_fn(40, 20, |x, _| image::Luma([(x < 20) as u8 * 255]));
        mask.save(folder.join("ab12.png")).unwrap();
        let source = jpeg(400, 200);
        let result = |name: &str, images| {
            let edits = format!(
                r#"{{"layers":[{{"adjustments":{{"exposure":{{"exposure":0.8}}}},
                "mask":[{{"type":"image","image":"{name}"}}]}}]}}"#
            );
            render(open(&source, 0).unwrap(), Some(&edits), None, images)
        };
        let plain = render(open(&source, 0).unwrap(), Some("{}"), None, None).unwrap();
        let layered = result("ab12", Some(&folder)).unwrap();
        let at = |photo: &Rendered, x: usize| photo.pixels[(100 * 400 + x) * 3 + 2] as i32;
        assert_ne!(at(&layered, 100), at(&plain, 100));
        assert_eq!(at(&layered, 300), at(&plain, 300));

        assert!(result("ab12", None).is_err());
        assert!(result("cd34", Some(&folder)).is_err());
        assert!(result("../ab12", Some(&folder)).is_err());
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn damaged_files_are_errors() {
        assert!(process(b"not an image", &[64], 0, None).is_err());
        assert!(render(open(&jpeg(8, 8), 0).unwrap(), Some("{"), None, None).is_err());
    }
}
