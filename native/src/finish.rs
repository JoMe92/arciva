//! The last steps of an export: sharpening for the output, and a watermark.

use crate::photo::Rendered;
use fast_image_resize::{images::Image, images::ImageRef, PixelType, ResizeOptions, Resizer};
use rayon::prelude::*;

/// Weaker differences are noise more often than detail.
const NOISE: f32 = 1.5;
/// Distance to the edges, as a part of the shorter side.
const MARGIN: f32 = 0.03;
/// Highest part of the photo that a watermark may cover.
const MAX_HEIGHT: f32 = 0.25;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Place {
    TopLeft,
    TopRight,
    Center,
    BottomLeft,
    BottomRight,
}

impl Place {
    pub fn parse(name: &str) -> Result<Self, String> {
        Ok(match name {
            "top-left" => Place::TopLeft,
            "top-right" => Place::TopRight,
            "center" => Place::Center,
            "bottom-left" => Place::BottomLeft,
            "bottom-right" => Place::BottomRight,
            _ => return Err(format!("unknown place: {name}")),
        })
    }
}

/// A drawing in one color. Its mask says how much of the color each pixel gets.
pub struct Mark {
    pub mask: Vec<u8>,
    pub width: u32,
    pub height: u32,
    pub place: Place,
    /// Width as a part of the photo.
    pub size: f32,
    pub opacity: f32,
    pub color: [u8; 3],
}

fn channels(photo: &Rendered) -> usize {
    if photo.has_alpha {
        4
    } else {
        3
    }
}

/// Brings out the finest details, which a smaller size and paper soften. Colors keep
/// their hue, because all channels change by the same amount.
pub fn sharpen(photo: &mut Rendered, amount: f32) {
    let (width, height) = (photo.width as usize, photo.height as usize);
    if amount <= 0.0 || width < 3 || height < 3 {
        return;
    }
    let bpp = channels(photo);
    let light: Vec<f32> = photo
        .pixels
        .par_chunks(bpp)
        .with_min_len(4096)
        .map(|p| 0.299 * p[0] as f32 + 0.587 * p[1] as f32 + 0.114 * p[2] as f32)
        .collect();
    photo
        .pixels
        .par_chunks_mut(width * bpp)
        .enumerate()
        .for_each(|(y, row)| {
            let line = |y: usize| &light[y * width..(y + 1) * width];
            let above = line(y.saturating_sub(1));
            let here = line(y);
            let below = line((y + 1).min(height - 1));
            let column = |x: usize| above[x] + 2.0 * here[x] + below[x];
            for (x, pixel) in row.chunks_mut(bpp).enumerate() {
                let sides = column(x.saturating_sub(1)) + column((x + 1).min(width - 1));
                let detail = here[x] - (sides + 2.0 * column(x)) / 16.0;
                let change = amount * detail.signum() * (detail.abs() - NOISE).max(0.0);
                for value in &mut pixel[..3] {
                    *value = (*value as f32 + change).round().clamp(0.0, 255.0) as u8;
                }
            }
        });
}

pub fn stamp(photo: &mut Rendered, mark: &Mark) -> Result<(), String> {
    if mark.width == 0
        || mark.height == 0
        || mark.mask.len() != mark.width as usize * mark.height as usize
    {
        return Err("unexpected size of the watermark".into());
    }
    let (photo_w, photo_h) = (photo.width as f32, photo.height as f32);
    let scale =
        (photo_w * mark.size / mark.width as f32).min(photo_h * MAX_HEIGHT / mark.height as f32);
    let side = |value: u32, most: u32| ((value as f32 * scale).round() as u32).clamp(1, most);
    let (width, height) = (
        side(mark.width, photo.width),
        side(mark.height, photo.height),
    );

    let source = ImageRef::new(mark.width, mark.height, &mark.mask, PixelType::U8)
        .map_err(|e| e.to_string())?;
    let mut mask = Image::new(width, height, PixelType::U8);
    Resizer::new()
        .resize(&source, &mut mask, &ResizeOptions::new())
        .map_err(|e| e.to_string())?;

    let margin = (photo_w.min(photo_h) * MARGIN).round() as u32;
    let near = |space: u32| margin.min(space);
    let (free_x, free_y) = (photo.width - width, photo.height - height);
    let (left, top) = match mark.place {
        Place::TopLeft => (near(free_x), near(free_y)),
        Place::TopRight => (free_x - near(free_x), near(free_y)),
        Place::Center => (free_x / 2, free_y / 2),
        Place::BottomLeft => (near(free_x), free_y - near(free_y)),
        Place::BottomRight => (free_x - near(free_x), free_y - near(free_y)),
    };

    let bpp = channels(photo);
    let row = photo.width as usize * bpp;
    let opacity = mark.opacity.clamp(0.0, 1.0);
    for (y, line) in mask.buffer().chunks(width as usize).enumerate() {
        let start = (top as usize + y) * row + left as usize * bpp;
        let pixels = &mut photo.pixels[start..start + width as usize * bpp];
        for (pixel, cover) in pixels.chunks_mut(bpp).zip(line) {
            let part = *cover as f32 / 255.0 * opacity;
            for (value, color) in pixel.iter_mut().zip(mark.color) {
                *value = (*value as f32 + (color as f32 - *value as f32) * part).round() as u8;
            }
            if let Some(alpha) = pixel.get_mut(3) {
                // On a transparent background it has to be seen as well.
                *alpha = (*alpha).max((part * 255.0).round() as u8);
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gray(width: u32, height: u32, value: u8) -> Rendered {
        Rendered {
            pixels: vec![value; (width * height * 3) as usize],
            has_alpha: false,
            width,
            height,
            icc: None,
            film: Default::default(),
        }
    }

    fn mark(place: Place) -> Mark {
        Mark {
            mask: vec![255; 40 * 10],
            width: 40,
            height: 10,
            place,
            size: 0.2,
            opacity: 0.5,
            color: [255; 3],
        }
    }

    fn at(photo: &Rendered, x: u32, y: u32) -> u8 {
        photo.pixels[((y * photo.width + x) * 3) as usize]
    }

    #[test]
    fn sharpening_only_changes_edges() {
        let mut photo = gray(20, 20, 100);
        for y in 0..20 {
            for x in 10..20 {
                let start = (y * 20 + x) * 3;
                photo.pixels[start..start + 3].fill(160);
            }
        }
        sharpen(&mut photo, 1.0);
        assert_eq!((at(&photo, 3, 9), at(&photo, 16, 9)), (100, 160));
        assert!(at(&photo, 9, 9) < 100 && at(&photo, 10, 9) > 160);
        assert_eq!(at(&photo, 9, 0), at(&photo, 9, 19));
    }

    #[test]
    fn no_sharpening_changes_nothing() {
        let mut photo = gray(5, 5, 7);
        photo.pixels[30] = 250;
        let before = photo.pixels.clone();
        sharpen(&mut photo, 0.0);
        assert_eq!(photo.pixels, before);
    }

    #[test]
    fn watermarks_lie_where_they_should() {
        for (place, inside) in [
            (Place::TopLeft, (5, 5)),
            (Place::TopRight, (194, 5)),
            (Place::Center, (100, 50)),
            (Place::BottomLeft, (5, 94)),
            (Place::BottomRight, (194, 94)),
        ] {
            let mut photo = gray(200, 100, 100);
            stamp(&mut photo, &mark(place)).unwrap();
            assert_eq!(at(&photo, inside.0, inside.1), 178, "{place:?}");
            assert_eq!(photo.pixels.iter().filter(|v| **v != 100).count(), 1200);
        }
    }

    #[test]
    fn watermarks_fit_into_tiny_and_narrow_photos() {
        for (width, height) in [(1, 1), (3, 400), (400, 3)] {
            let mut photo = gray(width, height, 100);
            let mark = Mark {
                size: 1.0,
                ..mark(Place::BottomRight)
            };
            stamp(&mut photo, &mark).unwrap();
        }
    }
}
