//! Turns photos by quarters.
//!
//! Neighbours in a row of the result come from different rows of the photo, which are far
//! apart in memory. Row by row, the processor waits for almost each pixel. In small blocks
//! most of them are already in its cache.

use image::{imageops, metadata::Orientation, DynamicImage, RgbImage};
use rayon::prelude::*;

const BLOCK: usize = 32;
const CHANNELS: usize = 3;

/// Turns by quarters of a full turn, clockwise.
pub fn turned(mut image: RgbImage, quarters: u8) -> RgbImage {
    match quarters % 4 {
        1 => sideways(&image, true),
        2 => {
            imageops::rotate180_in_place(&mut image);
            image
        }
        3 => sideways(&image, false),
        _ => image,
    }
}

/// The same for every kind of pixels. Almost all photos have 8 bits and no transparency.
pub fn turned_as_it_is(image: DynamicImage, quarters: u8) -> DynamicImage {
    match (image, quarters % 4) {
        (DynamicImage::ImageRgb8(image), quarters) => turned(image, quarters).into(),
        (image, 1) => image.rotate90(),
        (image, 2) => image.rotate180(),
        (image, 3) => image.rotate270(),
        (image, _) => image,
    }
}

/// Follows the orientation in the metadata of a file.
pub fn upright(image: DynamicImage, orientation: Orientation) -> DynamicImage {
    let (quarters, rest) = match orientation {
        Orientation::Rotate90 => (1, Orientation::NoTransforms),
        Orientation::Rotate270 => (3, Orientation::NoTransforms),
        Orientation::Rotate90FlipH => (1, Orientation::FlipHorizontal),
        Orientation::Rotate270FlipH => (3, Orientation::FlipHorizontal),
        rest => (0, rest),
    };
    let mut image = turned_as_it_is(image, quarters);
    image.apply_orientation(rest);
    image
}

fn sideways(image: &RgbImage, clockwise: bool) -> RgbImage {
    let (from_width, from_height) = (image.width() as usize, image.height() as usize);
    let (width, source) = (from_height, image.as_raw());
    let mut pixels = vec![0; source.len()];
    let bands = pixels.par_chunks_mut((width * CHANNELS * BLOCK).max(1));
    bands.enumerate().for_each(|(band, rows)| {
        for left in (0..width).step_by(BLOCK) {
            let right = (left + BLOCK).min(width);
            for (row, target) in rows.chunks_exact_mut(width * CHANNELS).enumerate() {
                let y = band * BLOCK + row;
                let (target, _) = target.as_chunks_mut::<CHANNELS>();
                for (x, pixel) in (left..right).zip(&mut target[left..right]) {
                    let (from_x, from_y) = if clockwise {
                        (y, from_height - 1 - x)
                    } else {
                        (from_width - 1 - y, x)
                    };
                    let start = (from_y * from_width + from_x) * CHANNELS;
                    pixel.copy_from_slice(&source[start..start + CHANNELS]);
                }
            }
        }
    });
    RgbImage::from_raw(image.height(), image.width(), pixels).expect("as many pixels as before")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Around the size of a block, where the edges are.
    const SIZES: [(u32, u32); 7] = [
        (1, 1),
        (1, 40),
        (40, 1),
        (32, 32),
        (31, 33),
        (64, 65),
        (100, 70),
    ];

    /// No two pixels are equal.
    fn photo(width: u32, height: u32) -> DynamicImage {
        RgbImage::from_fn(width, height, |x, y| image::Rgb([x as u8, y as u8, 7])).into()
    }

    #[test]
    fn photos_are_turned_like_the_library_does_it() {
        for (width, height) in SIZES {
            let photo = photo(width, height);
            for (quarters, expected) in [
                photo.clone(),
                photo.rotate90(),
                photo.rotate180(),
                photo.rotate270(),
                photo.clone(),
                photo.rotate90(),
            ]
            .iter()
            .enumerate()
            {
                let quarters = quarters as u8;
                assert!(&turned_as_it_is(photo.clone(), quarters) == expected);
                let deep = DynamicImage::from(photo.to_rgba16());
                let result = turned_as_it_is(deep, quarters);
                assert!(result == expected.to_rgba16().into());
            }
        }
    }

    #[test]
    fn all_orientations_are_followed() {
        for (width, height) in SIZES {
            for exif in 1..=8 {
                let orientation = Orientation::from_exif(exif).unwrap();
                let mut expected = photo(width, height);
                expected.apply_orientation(orientation);
                let result = upright(photo(width, height), orientation);
                assert!(result == expected, "{exif} at {width} x {height}");
            }
        }
    }
}
