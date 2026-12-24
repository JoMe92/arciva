//! Joins photos without visible edges: large areas change slowly from one to the other,
//! details quickly, so that nothing is seen twice.

use image::RgbImage;
use rayon::prelude::*;

/// Colors are kept as whole numbers, which need half the memory.
const COLOR: f32 = 64.0;
const WEIGHT: f32 = 16384.0;

/// A photo on its place. Left and top are multiples of `1 << levels`.
pub struct Layer {
    pub left: usize,
    pub top: usize,
    pub image: RgbImage,
    /// How much each pixel counts. All layers together have 1 at each place, or 0.
    pub weights: Vec<f32>,
}

pub struct Blender {
    sizes: Vec<(usize, usize)>,
    /// Per level, three colors one after the other.
    colors: Vec<Vec<i16>>,
    weights: Vec<Vec<i16>>,
}

fn half((width, height): (usize, usize)) -> (usize, usize) {
    (width.div_ceil(2), height.div_ceil(2))
}

fn shrink(source: &[f32], (width, height): (usize, usize)) -> Vec<f32> {
    const PARTS: [f32; 5] = [0.0625, 0.25, 0.375, 0.25, 0.0625];
    let (small_width, small_height) = half((width, height));
    let near = |i: usize, k: usize, end: usize| (i + k).saturating_sub(2).min(end - 1);
    let mut target = vec![0.0; small_width * small_height];
    target
        .par_chunks_mut(small_width)
        .enumerate()
        .for_each_init(
            || vec![0.0f32; width],
            |line, (y, to)| {
                line.fill(0.0);
                for (k, part) in PARTS.iter().enumerate() {
                    let row = near(2 * y, k, height) * width;
                    for (sum, value) in line.iter_mut().zip(&source[row..row + width]) {
                        *sum += part * value;
                    }
                }
                for (x, value) in to.iter_mut().enumerate() {
                    *value = if x >= 1 && 2 * x + 2 < width {
                        let at = &line[2 * x - 2..2 * x + 3];
                        PARTS.iter().zip(at).map(|(part, value)| part * value).sum()
                    } else {
                        (0..5).map(|k| PARTS[k] * line[near(2 * x, k, width)]).sum()
                    };
                }
            },
        );
    target
}

/// Calls `each` with the rows of the enlarged `source` and those of `target`.
fn enlarge<T: Send>(
    source: &[f32],
    (width, height): (usize, usize),
    target: &mut [T],
    each: impl Fn(usize, &[f32], &mut [T]) + Sync,
) {
    let (small_width, small_height) = half((width, height));
    target.par_chunks_mut(width).enumerate().for_each_init(
        || (vec![0.0f32; small_width], vec![0.0f32; width]),
        |(line, wide), (y, to)| {
            let row = |i: usize| {
                let i = i.min(small_height - 1) * small_width;
                &source[i..i + small_width]
            };
            let middle = y / 2;
            if y % 2 == 0 {
                let (above, here, below) =
                    (row(middle.saturating_sub(1)), row(middle), row(middle + 1));
                for x in 0..small_width {
                    line[x] = 0.125 * (above[x] + below[x]) + 0.75 * here[x];
                }
            } else {
                let (above, below) = (row(middle), row(middle + 1));
                for x in 0..small_width {
                    line[x] = 0.5 * (above[x] + below[x]);
                }
            }
            for (x, value) in wide.iter_mut().enumerate() {
                let i = x / 2;
                let next = line[(i + 1).min(small_width - 1)];
                *value = if x % 2 == 0 {
                    0.125 * (line[i.saturating_sub(1)] + next) + 0.75 * line[i]
                } else {
                    0.5 * (line[i] + next)
                };
            }
            each(y, wide, to);
        },
    );
}

impl Blender {
    pub fn new(width: usize, height: usize, levels: usize) -> Self {
        let mut sizes = vec![(width, height)];
        for level in 0..levels {
            sizes.push(half(sizes[level]));
        }
        Self {
            colors: sizes.iter().map(|(w, h)| vec![0; 3 * w * h]).collect(),
            weights: sizes.iter().map(|(w, h)| vec![0; w * h]).collect(),
            sizes,
        }
    }

    /// Levels for a picture of this size, down to a few pixels.
    pub fn levels(width: usize, height: usize, most: usize) -> usize {
        (width.min(height).max(1).ilog2() as usize)
            .saturating_sub(3)
            .min(most)
    }

    pub fn add(&mut self, layer: Layer) {
        let Layer {
            left,
            top,
            image,
            weights,
        } = layer;
        let last = self.sizes.len() - 1;
        let mut sizes = vec![(image.width() as usize, image.height() as usize)];
        let mut pyramid = vec![weights];
        for level in 0..last {
            pyramid.push(shrink(&pyramid[level], sizes[level]));
            sizes.push(half(sizes[level]));
        }
        for level in 0..=last {
            let (width, _) = sizes[level];
            let (whole, _) = self.sizes[level];
            let (left, top) = (left >> level, top >> level);
            self.weights[level]
                .par_chunks_mut(whole)
                .skip(top)
                .zip(pyramid[level].par_chunks(width))
                .for_each(|(to, from)| {
                    for (to, weight) in to[left..left + width].iter_mut().zip(from) {
                        *to = to.saturating_add((weight * WEIGHT).round() as i16);
                    }
                });
        }
        for channel in 0..3 {
            let mut current: Vec<f32> = image
                .as_raw()
                .par_chunks_exact(3)
                .map(|pixel| pixel[channel] as f32)
                .collect();
            for level in 0..=last {
                let size = sizes[level];
                let smaller = (level < last).then(|| shrink(&current, size));
                if let Some(smaller) = &smaller {
                    // Only what the smaller picture does not have.
                    enlarge(smaller, size, &mut current, |_, wide, to| {
                        to.iter_mut().zip(wide).for_each(|(to, value)| *to -= value)
                    });
                }
                let (whole, high) = self.sizes[level];
                let (left, top) = (left >> level, top >> level);
                self.colors[level][channel * whole * high..(channel + 1) * whole * high]
                    .par_chunks_mut(whole)
                    .skip(top)
                    .zip(current.par_chunks(size.0))
                    .zip(pyramid[level].par_chunks(size.0))
                    .for_each(|((to, from), weights)| {
                        let to = &mut to[left..left + size.0];
                        for ((to, value), weight) in to.iter_mut().zip(from).zip(weights) {
                            *to = to.saturating_add((value * weight * COLOR).round() as i16);
                        }
                    });
                if let Some(smaller) = smaller {
                    current = smaller;
                }
            }
        }
    }

    pub fn finish(mut self) -> RgbImage {
        let (width, height) = self.sizes[0];
        let mut pixels = vec![0u8; 3 * width * height];
        for channel in 0..3 {
            let mut current: Vec<f32> = Vec::new();
            for level in (0..self.sizes.len()).rev() {
                let size = self.sizes[level];
                let area = size.0 * size.1;
                let (colors, weights) = (&self.colors[level], &self.weights[level]);
                let value = |i: usize| {
                    let weight = weights[i] as f32 / WEIGHT;
                    if weight < 1e-3 {
                        0.0
                    } else {
                        colors[channel * area + i] as f32 / COLOR / weight
                    }
                };
                let mut larger = vec![0.0; area];
                if current.is_empty() {
                    larger
                        .par_iter_mut()
                        .enumerate()
                        .for_each(|(i, to)| *to = value(i));
                } else {
                    enlarge(&current, size, &mut larger, |y, wide, to| {
                        for (x, (to, wide)) in to.iter_mut().zip(wide).enumerate() {
                            *to = wide + value(y * size.0 + x);
                        }
                    });
                }
                current = larger;
            }
            pixels
                .par_chunks_exact_mut(3)
                .zip(&current)
                .for_each(|(pixel, value)| pixel[channel] = value.round().clamp(0.0, 255.0) as u8);
        }
        self.colors.clear();
        RgbImage::from_raw(width as u32, height as u32, pixels).expect("size of the pixels")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgb;

    fn picture(width: u32, height: u32) -> RgbImage {
        RgbImage::from_fn(width, height, |x, y| {
            Rgb([
                (x * 5 % 256) as u8,
                (y * 3 % 256) as u8,
                ((x + y) % 256) as u8,
            ])
        })
    }

    #[test]
    fn a_single_photo_stays_as_it_is() {
        for (width, height) in [(200, 133), (97, 64)] {
            let image = picture(width, height);
            let mut blender = Blender::new(width as usize, height as usize, 4);
            blender.add(Layer {
                left: 0,
                top: 0,
                weights: vec![1.0; (width * height) as usize],
                image: image.clone(),
            });
            let result = blender.finish();
            let most = result
                .as_raw()
                .iter()
                .zip(image.as_raw())
                .map(|(a, b)| a.abs_diff(*b))
                .max();
            assert!(most <= Some(1), "{most:?}");
        }
    }

    #[test]
    fn different_brightness_changes_slowly() {
        let mut blender = Blender::new(256, 64, 4);
        for (left, light) in [(0, 100), (64, 140)] {
            blender.add(Layer {
                left,
                top: 0,
                image: RgbImage::from_pixel(192, 64, Rgb([light; 3])),
                weights: (0..192 * 64)
                    .map(|i| ((left + i % 192 < 128) == (left == 0)) as u8 as f32)
                    .collect(),
            });
        }
        let result = blender.finish();
        let row: Vec<i32> = (0..256)
            .map(|x| result.get_pixel(x, 32)[0] as i32)
            .collect();
        assert!((row[0] - 100).abs() <= 1 && (row[255] - 140).abs() <= 1);
        assert!(row.windows(2).all(|two| (two[1] - two[0]).abs() <= 4));
    }
}
