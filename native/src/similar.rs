//! Finds photos that show nearly the same, such as several shots of one scene.
//!
//! A photo is described by whether it becomes brighter from one spot to the next, which
//! does not depend on the exposure, and by its rough colors.

use crate::photo;
use image::RgbImage;
use rayon::prelude::*;
use std::panic::catch_unwind;
use std::path::PathBuf;

const GRID: usize = 16;
const COLORS: usize = 4;
const STRUCTURE_BYTES: usize = 2 * GRID * GRID / 8;
/// Bytes of a description.
pub const LOOK_BYTES: usize = STRUCTURE_BYTES + COLORS * COLORS * 3;

/// Seconds between the shots of a series.
const SERIES_SECONDS: f64 = 60.0;

struct Limits {
    /// Differing bits of the structure, of 512.
    structure: u32,
    /// Average difference of a color, of 255.
    color: u32,
}

/// Shots taken right after each other may differ more.
const SERIES: Limits = Limits {
    structure: 180,
    color: 14,
};
const OTHERS: Limits = Limits {
    structure: 154,
    color: 9,
};

/// The descriptions of image files. Those that cannot be read have none.
pub fn describe_files(paths: &[PathBuf]) -> Vec<Option<Vec<u8>>> {
    let describe = |path: &PathBuf| {
        let bytes = std::fs::read(path).ok()?;
        // One broken photo must not cost the others their descriptions.
        catch_unwind(|| {
            let image = photo::open(&bytes, 0).ok()?.image;
            describe(&photo::flatten(image))
        })
        .ok()?
    };
    paths.par_iter().map(describe).collect()
}

fn describe(image: &RgbImage) -> Option<Vec<u8>> {
    if image.width() < 32 || image.height() < 32 {
        return None;
    }
    let mut look = Vec::with_capacity(LOOK_BYTES);
    let brightness = |cells: Vec<[f32; 3]>| -> Vec<f32> {
        let gray = |[r, g, b]: [f32; 3]| 0.3 * r + 0.59 * g + 0.11 * b;
        cells.into_iter().map(gray).collect()
    };
    let across = brightness(averages(image, GRID + 1, GRID));
    let down = brightness(averages(image, GRID, GRID + 1));
    let rises = (0..GRID * GRID)
        .map(|i| {
            let start = i / GRID * (GRID + 1) + i % GRID;
            across[start + 1] > across[start]
        })
        .chain((0..GRID * GRID).map(|i| down[i + GRID] > down[i]));
    let rises: Vec<bool> = rises.collect();
    look.extend(
        rises
            .chunks(8)
            .map(|bits| bits.iter().fold(0u8, |byte, bit| byte << 1 | *bit as u8)),
    );
    let colors = averages(image, COLORS, COLORS);
    look.extend(
        colors
            .into_iter()
            .flatten()
            .map(|value| value.round() as u8),
    );
    Some(look)
}

/// The average colors of `columns` times `rows` equal parts.
fn averages(image: &RgbImage, columns: usize, rows: usize) -> Vec<[f32; 3]> {
    let (width, height) = (image.width() as usize, image.height() as usize);
    let mut sums = vec![[0f32; 4]; columns * rows];
    for (y, line) in image.as_raw().chunks_exact(3 * width).enumerate() {
        let row = y * rows / height * columns;
        for (x, pixel) in line.as_chunks::<3>().0.iter().enumerate() {
            let sum = &mut sums[row + x * columns / width];
            for channel in 0..3 {
                sum[channel] += pixel[channel] as f32;
            }
            sum[3] += 1.0;
        }
    }
    sums.into_iter()
        .map(|[r, g, b, count]| [r / count, g / count, b / count])
        .collect()
}

fn alike(a: &[u8], b: &[u8], limits: &Limits) -> bool {
    let (structure_a, colors_a) = a.split_at(STRUCTURE_BYTES);
    let (structure_b, colors_b) = b.split_at(STRUCTURE_BYTES);
    let words = |bytes: &'_ [u8]| -> [u64; STRUCTURE_BYTES / 8] {
        std::array::from_fn(|i| u64::from_ne_bytes(bytes[8 * i..8 * i + 8].try_into().unwrap()))
    };
    let pairs = words(structure_a).into_iter().zip(words(structure_b));
    if pairs.map(|(a, b)| (a ^ b).count_ones()).sum::<u32>() > limits.structure {
        return false;
    }
    let pairs = colors_a.iter().zip(colors_b);
    let difference: u32 = pairs.map(|(a, b)| a.abs_diff(*b) as u32).sum();
    difference <= limits.color * colors_a.len() as u32
}

/// Groups of at least two photos, as positions in `photos`, in the given order.
///
/// A photo is a description and the time it was taken in seconds, if known.
pub fn groups(photos: &[(Vec<u8>, Option<f64>)]) -> Result<Vec<Vec<usize>>, String> {
    if photos.iter().any(|(look, _)| look.len() != LOOK_BYTES) {
        return Err("not a description of a photo".into());
    }
    let pairs: Vec<(usize, usize)> = (0..photos.len())
        .into_par_iter()
        .flat_map_iter(|i| {
            let (look, time) = &photos[i];
            (i + 1..photos.len()).filter_map(move |j| {
                let (other, other_time) = &photos[j];
                let series = matches!((time, other_time), (Some(a), Some(b)) if (a - b).abs() <= SERIES_SECONDS);
                alike(look, other, if series { &SERIES } else { &OTHERS }).then_some((i, j))
            })
        })
        .collect();

    // The first photo of a group stands for it.
    let mut first: Vec<usize> = (0..photos.len()).collect();
    fn find(first: &mut [usize], mut i: usize) -> usize {
        while first[i] != i {
            first[i] = first[first[i]];
            i = first[i];
        }
        i
    }
    for (i, j) in pairs {
        let (a, b) = (find(&mut first, i), find(&mut first, j));
        first[a.max(b)] = a.min(b);
    }
    let mut groups: Vec<Vec<usize>> = vec![Vec::new(); photos.len()];
    for i in 0..photos.len() {
        groups[find(&mut first, i)].push(i);
    }
    groups.retain(|group| group.len() > 1);
    Ok(groups)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{imageops, Rgb};

    /// Soft blobs. `shift` moves them a little, as a hand that holds the camera does.
    fn scene(seed: u32, shift: f32, light: f32) -> RgbImage {
        RgbImage::from_fn(256, 192, |x, y| {
            let (x, y) = (x as f32 + shift, y as f32);
            let s = seed as f32;
            let a = (x / (17.0 + s) + s).sin() * (y / (23.0 - s) + 2.0 * s).cos();
            let b = (x / 41.0 + y / (19.0 + 3.0 * s)).sin();
            Rgb([0.9, 1.0, 0.7 + 0.1 * s]
                .map(|c: f32| ((130.0 + 60.0 * a + 40.0 * b) * c * light).clamp(0.0, 255.0) as u8))
        })
    }

    fn found(images: &[(RgbImage, Option<f64>)]) -> Vec<Vec<usize>> {
        let photos: Vec<_> = images
            .iter()
            .map(|(image, time)| (describe(image).unwrap(), *time))
            .collect();
        groups(&photos).unwrap()
    }

    #[test]
    fn shots_of_one_scene_form_a_group() {
        let images = [
            (scene(1, 0.0, 1.0), None),
            (scene(3, 0.0, 1.0), None),
            (scene(1, 2.0, 1.0), None),
            (scene(5, 0.0, 1.0), None),
            (scene(3, 1.0, 1.03), None),
            (scene(1, 3.0, 0.97), None),
        ];
        assert_eq!(found(&images), [vec![0, 2, 5], vec![1, 4]]);
    }

    #[test]
    fn a_smaller_copy_is_found() {
        let photo = scene(2, 0.0, 1.0);
        let copy = imageops::resize(&photo, 128, 96, imageops::FilterType::Triangle);
        assert_eq!(found(&[(photo, None), (copy, None)]), [vec![0, 1]]);
    }

    #[test]
    fn a_series_may_differ_more() {
        let (a, b) = (scene(1, 0.0, 1.0), scene(1, 0.0, 1.1));
        let shots = |seconds| [(a.clone(), Some(0.0)), (b.clone(), Some(seconds))];
        assert_eq!(found(&shots(3.0)), [vec![0, 1]]);
        assert!(found(&shots(86400.0)).is_empty());
    }

    #[test]
    fn unreadable_files_have_no_description() {
        assert_eq!(describe_files(&["/does/not/exist.jpg".into()]), [None]);
        assert!(describe(&RgbImage::new(8, 8)).is_none());
        assert!(groups(&[(vec![0; 3], None)]).is_err());
    }
}
