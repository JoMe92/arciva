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
const COLOR_BYTES: usize = COLORS * COLORS * 3;
/// Bytes of a description.
pub const LOOK_BYTES: usize = STRUCTURE_BYTES + COLOR_BYTES;

/// Descriptions that are compared with each other before the next ones. Two blocks fit into
/// the second cache of each core.
const BLOCK: usize = if cfg!(test) { 64 } else { 512 };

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
    // The first pixel of each column, so that none has to be asked for its column.
    let starts: Vec<usize> = (0..=columns)
        .map(|c| (c * width).div_ceil(columns))
        .collect();
    let mut sums = vec![[0u64; 4]; columns * rows];
    for (y, line) in image.as_raw().chunks_exact(3 * width).enumerate() {
        let row = y * rows / height * columns;
        let (pixels, _) = line.as_chunks::<3>();
        for (sum, ends) in sums[row..row + columns].iter_mut().zip(starts.windows(2)) {
            let part = &pixels[ends[0]..ends[1]];
            let line = part.iter().fold([0u32; 3], |[r, g, b], pixel| {
                [
                    r + pixel[0] as u32,
                    g + pixel[1] as u32,
                    b + pixel[2] as u32,
                ]
            });
            for channel in 0..3 {
                sum[channel] += line[channel] as u64;
            }
            sum[3] += part.len() as u64;
        }
    }
    sums.into_iter()
        .map(|[r, g, b, count]| [r, g, b].map(|sum| sum as f32 / count as f32))
        .collect()
}

/// A description in a form that is compared fast.
struct Look {
    structure: [u64; STRUCTURE_BYTES / 8],
    colors: [u8; COLOR_BYTES],
    /// The sum of the colors.
    light: u32,
    time: Option<f64>,
    /// The position among all photos.
    place: usize,
}

impl Look {
    fn new(place: usize, (bytes, time): &(Vec<u8>, Option<f64>)) -> Option<Self> {
        let (structure, colors) = bytes.split_at_checked(STRUCTURE_BYTES)?;
        let words = structure.as_chunks::<8>().0;
        Some(Self {
            structure: std::array::from_fn(|i| u64::from_ne_bytes(words[i])),
            colors: colors.try_into().ok()?,
            light: colors.iter().map(|value| *value as u32).sum(),
            time: *time,
            place,
        })
    }

    fn is_like(&self, other: &Self) -> bool {
        let series = matches!(
            (self.time, other.time),
            (Some(a), Some(b)) if (a - b).abs() <= SERIES_SECONDS
        );
        let limits = if series { &SERIES } else { &OTHERS };
        let words = self.structure.iter().zip(&other.structure);
        if words.map(|(a, b)| (a ^ b).count_ones()).sum::<u32>() > limits.structure {
            return false;
        }
        let colors = self.colors.iter().zip(&other.colors);
        let difference: u32 = colors.map(|(a, b)| a.abs_diff(*b) as u32).sum();
        difference <= limits.color * COLOR_BYTES as u32
    }
}

/// Pairs of photos that show nearly the same, as positions in `photos` with the smaller
/// one first. Only pairs with a photo from `first_new` on: the photos before it were
/// compared with each other earlier, so a library is not compared again for some new ones.
///
/// A photo is a description and the time it was taken in seconds, if known.
pub fn pairs(
    photos: &[(Vec<u8>, Option<f64>)],
    first_new: usize,
) -> Result<Vec<(usize, usize)>, String> {
    let looks = photos.iter().enumerate();
    let mut looks: Vec<Look> = looks
        .map(|(place, photo)| Look::new(place, photo))
        .collect::<Option<_>>()
        .ok_or("not a description of a photo")?;
    // The sums of two photos differ by no more than their colors do. So each photo is only
    // compared with those of nearly the same sum, and not with all of a large library.
    looks.sort_unstable_by_key(|look| look.light);
    let most = SERIES.color.max(OTHERS.color) * COLOR_BYTES as u32;
    let mut new: Vec<&Look> = looks
        .iter()
        .filter(|look| look.place >= first_new)
        .collect();
    new.sort_unstable_by_key(|look| look.light);
    let looks = &looks;
    // In blocks that stay in the cache. Otherwise each photo reads all those near it from
    // the memory, and all cores wait for it.
    Ok(new
        .par_chunks(BLOCK)
        .flat_map_iter(|block| {
            let darkest = block[0].light.saturating_sub(most);
            let brightest = block[block.len() - 1].light + most;
            let near = &looks[looks.partition_point(|other| other.light < darkest)..];
            let near = &near[..near.partition_point(|other| other.light <= brightest)];
            let mut pairs = Vec::new();
            for others in near.chunks(BLOCK) {
                for look in block {
                    let from = others.partition_point(|other| other.light + most < look.light);
                    let like = others[from..]
                        .iter()
                        .take_while(|other| other.light <= look.light + most)
                        // Two new photos meet twice, and count where the later one looks.
                        .filter(|other| other.place < look.place && look.is_like(other));
                    pairs.extend(like.map(|other| (other.place, look.place)));
                }
            }
            pairs
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{imageops, Rgb};

    /// Groups of at least two photos, as positions in `photos`, in the given order.
    fn groups(photos: &[(Vec<u8>, Option<f64>)]) -> Result<Vec<Vec<usize>>, String> {
        // The first photo of a group stands for it.
        let mut first: Vec<usize> = (0..photos.len()).collect();
        fn find(first: &mut [usize], mut i: usize) -> usize {
            while first[i] != i {
                first[i] = first[first[i]];
                i = first[i];
            }
            i
        }
        for (i, j) in pairs(photos, 0)? {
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
    fn no_pair_is_missed_among_many() {
        let mut state = 1u32;
        let mut random = move |most: u32| {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (state >> 8) % most
        };
        let scenes: Vec<Vec<u8>> = (0..40)
            .map(|_| (0..LOOK_BYTES).map(|_| random(256) as u8).collect())
            .collect();
        // Around the limits, so that some belong together and others do not.
        let photos: Vec<(Vec<u8>, Option<f64>)> = (0..400)
            .map(|i| {
                let mut look = scenes[i % scenes.len()].clone();
                for _ in 0..random(130) {
                    look[random(STRUCTURE_BYTES as u32) as usize] ^= 1 << random(8);
                }
                let step = random(16) as i32 - 8;
                for color in &mut look[STRUCTURE_BYTES..] {
                    *color = (*color as i32 + step).clamp(0, 255) as u8;
                }
                (look, (i % 3 > 0).then(|| random(400) as f64))
            })
            .collect();

        let looks: Vec<Look> = (0..photos.len())
            .map(|i| Look::new(i, &photos[i]).unwrap())
            .collect();
        let mut names: Vec<usize> = (0..photos.len()).collect();
        for i in 0..photos.len() {
            for j in i + 1..photos.len() {
                if looks[i].is_like(&looks[j]) && names[i] != names[j] {
                    let (keep, drop) = (names[i].min(names[j]), names[i].max(names[j]));
                    names.iter_mut().for_each(|name| {
                        if *name == drop {
                            *name = keep
                        }
                    });
                }
            }
        }
        let expected: Vec<Vec<usize>> = (0..photos.len())
            .map(|name| (0..photos.len()).filter(|i| names[*i] == name).collect())
            .filter(|group: &Vec<usize>| group.len() > 1)
            .collect();
        assert!(expected.len() > 10);
        assert_eq!(groups(&photos).unwrap(), expected);

        // New photos are compared with all, and the others not with each other again.
        let mut all = pairs(&photos, 0).unwrap();
        all.sort_unstable();
        assert!(all.iter().all(|(i, j)| i < j));
        let mut with_new = pairs(&photos, 300).unwrap();
        with_new.sort_unstable();
        all.retain(|(_, j)| *j >= 300);
        assert!(all.len() > 10);
        assert_eq!(with_new, all);
        assert!(pairs(&photos, photos.len()).unwrap().is_empty());
    }

    #[test]
    fn each_pixel_counts_for_the_part_it_lies_in() {
        // Sizes that cannot be divided by the number of parts.
        for (width, height) in [(32, 33), (101, 67), (256, 171)] {
            let image = scene(2, 0.0, 1.0);
            let image = imageops::crop_imm(&image, 0, 0, width, height).to_image();
            for (columns, rows) in [(17, 16), (16, 17), (4, 4)] {
                let mut sums = vec![[0u32; 4]; columns * rows];
                for (x, y, Rgb([r, g, b])) in image.enumerate_pixels() {
                    let column = x as usize * columns / width as usize;
                    let row = y as usize * rows / height as usize;
                    let sum = &mut sums[row * columns + column];
                    for (sum, value) in sum.iter_mut().zip([*r, *g, *b, 1]) {
                        *sum += value as u32;
                    }
                }
                let expected: Vec<_> = sums
                    .iter()
                    .map(|[r, g, b, n]| [r, g, b].map(|sum| *sum as f32 / *n as f32))
                    .collect();
                assert_eq!(averages(&image, columns, rows), expected);
            }
        }
    }

    #[test]
    fn unreadable_files_have_no_description() {
        assert_eq!(describe_files(&["/does/not/exist.jpg".into()]), [None]);
        assert!(describe(&RgbImage::new(8, 8)).is_none());
        assert!(pairs(&[(vec![0; 3], None)], 0).is_err());
    }
}
