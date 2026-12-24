//! Corrects bent lines and dark corners like the camera did it.
//!
//! Many small cameras, drones and phones have lenses that rely on their software. How
//! much it corrects is stored differently by every maker, or not at all. But RAW files
//! contain the finished picture of the camera, so the sensor data is compared with it.

use crate::raw::Linear;
use image::RgbImage;
use rayon::prelude::*;

/// Long edges at which the photos are compared, from coarse to fine.
const LEVELS: [usize; 4] = [64, 128, 256, 512];
/// Straight lines look straight if the magnification varies by less.
const VISIBLE_BEND: f32 = 0.004;
/// Below this, the photos are too different to rely on the comparison.
const MIN_LIKENESS: f32 = 0.6;

/// Distances are measured from the middle; the corners have the distance 1.
#[derive(Debug, Clone, Copy, Default)]
pub struct Lens {
    /// Magnification at the distance r: `1 + m[0] + m[1] * r² + m[2] * r⁴`, followed by
    /// the shift to the right and down.
    bend: [f32; 5],
    /// Brightness at the distance r: `1 + g[0] * r² + g[1] * r⁴`.
    gain: [f32; 2],
}

/// Values from 0 to 1 for one brightness per pixel.
struct Plane {
    width: usize,
    height: usize,
    values: Vec<f32>,
}

impl Plane {
    fn new(width: usize, height: usize, value: impl Fn(usize, usize) -> f32 + Sync) -> Self {
        let values = (0..height)
            .into_par_iter()
            .flat_map_iter(|y| {
                let value = &value;
                (0..width).map(move |x| value(x, y))
            })
            .collect();
        Self {
            width,
            height,
            values,
        }
    }

    /// Averages of the pixels that each new one stands for.
    fn shrunk(
        size: [usize; 2],
        from: [usize; 2],
        value: impl Fn(usize, usize) -> f32 + Sync,
    ) -> Self {
        // A few pixels are enough where there are hundreds.
        let places = |to: usize, length: usize, from: usize| {
            let start = to * from / length;
            let end = ((to + 1) * from / length).max(start + 1).min(from);
            (start..end).step_by((end - start).div_ceil(6))
        };
        Self::new(size[0], size[1], |x, y| {
            let (mut sum, mut count) = (0.0, 0.0);
            for from_y in places(y, size[1], from[1]) {
                for from_x in places(x, size[0], from[0]) {
                    sum += value(from_x, from_y);
                    count += 1.0;
                }
            }
            sum / count
        })
    }

    fn mapped(mut self, change: fn(f32) -> f32) -> Self {
        for value in &mut self.values {
            *value = change(*value);
        }
        self
    }

    fn at(&self, x: usize, y: usize) -> f32 {
        self.values[y * self.width + x]
    }

    /// Between the pixels. Beyond the edges, the last pixel counts.
    fn sample(&self, x: f32, y: f32) -> f32 {
        let x = x.clamp(0.0, self.width as f32 - 1.001);
        let y = y.clamp(0.0, self.height as f32 - 1.001);
        let (left, top) = (x as usize, y as usize);
        let (u, v) = (x - left as f32, y - top as f32);
        let row = |y| self.at(left, y) * (1.0 - u) + self.at(left + 1, y) * u;
        row(top) * (1.0 - v) + row(top + 1) * v
    }

    fn blurred(&self, reach: usize) -> Self {
        let (width, height) = (self.width, self.height);
        let near = |at: usize, length| at.saturating_sub(reach)..(at + reach + 1).min(length);
        let across = Self::new(width, height, |x, y| {
            let near = near(x, width);
            let count = near.len() as f32;
            near.map(|x| self.at(x, y)).sum::<f32>() / count
        });
        Self::new(width, height, |x, y| {
            let near = near(y, height);
            let count = near.len() as f32;
            near.map(|y| across.at(x, y)).sum::<f32>() / count
        })
    }

    /// Only the details, equally strong everywhere. So it does not matter that the
    /// photos have different colors and contrast.
    fn details(&self) -> Self {
        let around = self.blurred(4);
        let (width, height) = (self.width, self.height);
        let fine = Self::new(width, height, |x, y| self.at(x, y) - around.at(x, y));
        let strength = Self::new(width, height, |x, y| fine.at(x, y).powi(2)).blurred(8);
        Self::new(width, height, |x, y| {
            fine.at(x, y) / (strength.at(x, y).sqrt() + 0.008)
        })
    }
}

/// How alike two planes are, from 0 to 1.
fn likeness(a: &[f32], b: &[f32]) -> f32 {
    let product = |a: &[f32], b: &[f32]| a.iter().zip(b).map(|(a, b)| a * b).sum::<f32>();
    product(a, b) / (product(a, a) * product(b, b)).sqrt().max(1e-9)
}

/// Solves the equations of a least squares fit.
fn solve<const N: usize>(mut matrix: [[f64; N]; N], mut right: [f64; N]) -> [f64; N] {
    for (index, row) in matrix.iter_mut().enumerate() {
        row[index] = row[index] * 1.0001 + 1e-9;
    }
    for pivot in 0..N {
        for row in pivot + 1..N {
            let factor = matrix[row][pivot] / matrix[pivot][pivot];
            let above = matrix[pivot];
            for (value, above) in matrix[row].iter_mut().zip(above).skip(pivot) {
                *value -= factor * above;
            }
            right[row] -= factor * right[pivot];
        }
    }
    for pivot in (0..N).rev() {
        let known: f64 = (pivot + 1..N).map(|c| matrix[pivot][c] * right[c]).sum();
        right[pivot] = (right[pivot] - known) / matrix[pivot][pivot];
    }
    right
}

impl Lens {
    /// Where the pixel of the finished photo comes from, and the square of its distance.
    fn origin(&self, size: [usize; 2], x: f32, y: f32) -> (f32, f32, f32) {
        let [middle_x, middle_y] = size.map(|side| (side as f32 - 1.0) / 2.0);
        let half = (size[0] as f32).hypot(size[1] as f32) / 2.0;
        let (x, y) = (x - middle_x, y - middle_y);
        let square = (x * x + y * y) / (half * half);
        let [m0, m1, m2, right, down] = self.bend;
        let scale = 1.0 + m0 + (m1 + m2 * square) * square;
        (
            x * scale + middle_x + right * half,
            y * scale + middle_y + down * half,
            square,
        )
    }

    fn brightness(&self, square: f32) -> f32 {
        1.0 + (self.gain[0] + self.gain[1] * square) * square
    }

    /// What the camera corrected in `reference`, its picture of the same shot. Nothing
    /// if there is not anything to see.
    pub fn find(photo: &Linear, reference: &RgbImage) -> Option<Self> {
        let from = [reference.width() as usize, reference.height() as usize];
        let shape = |[width, height]: [usize; 2]| width as f32 / height as f32;
        let longest = from[0].max(from[1]);
        if from[0].min(from[1]) < LEVELS[1] / 2
            || longest < LEVELS[1]
            || (shape(from) / shape([photo.width, photo.height]) - 1.0).abs() > 0.02
        {
            return None;
        }
        let ours = Plane::shrunk(from, [photo.width, photo.height], |x, y| {
            let at = (y * photo.width + x) * 3;
            let [r, g, b] = [0, 1, 2].map(|color| photo.pixels[at + color] as f32);
            (0.26 * r + 0.68 * g + 0.06 * b) / 65535.0
        });
        let theirs = Plane::shrunk(from, from, |x, y| {
            let [r, g, b] = reference.get_pixel(x as u32, y as u32).0.map(f32::from);
            (0.3 * r + 0.59 * g + 0.11 * b) / 255.0
        });

        let mut lens = Self::default();
        let mut alike = 0.0;
        for level in LEVELS.into_iter().filter(|level| *level <= longest) {
            let size = from.map(|side| (side * level / longest).max(1));
            let shrink = |plane: &Plane, curve: fn(f32) -> f32| {
                Plane::shrunk(size, from, |x, y| plane.at(x, y))
                    .mapped(curve)
                    .details()
            };
            let ours = shrink(&ours, |value| value.max(0.0).sqrt());
            let theirs = shrink(&theirs, |value| value);
            alike = lens.approach(&ours, &theirs);
        }
        if alike < MIN_LIKENESS {
            return None;
        }
        lens.brighten(&ours, &theirs);

        let scale = |r: f32| (lens.bend[1] + lens.bend[2] * r * r) * r * r;
        let scales = [0.0, 0.25, 0.5, 0.75, 1.0].map(scale);
        let most = scales.iter().copied().fold(f32::MIN, f32::max);
        let least = scales.iter().copied().fold(f32::MAX, f32::min);
        if most - least < VISIBLE_BEND {
            // Another way to cut the edges is no reason to calculate all pixels anew.
            lens.bend = [0.0; 5];
        }
        (lens.bend != [0.0; 5] || lens.gain != [0.0; 2]).then_some(lens)
    }

    /// Improves the magnification step by step and returns how alike the planes are.
    fn approach(&mut self, ours: &Plane, theirs: &Plane) -> f32 {
        let (width, height) = (ours.width, ours.height);
        let half = (width as f32).hypot(height as f32) / 2.0;
        let [middle_x, middle_y] = [width, height].map(|side| (side as f32 - 1.0) / 2.0);
        let across = Plane::new(width, height, |x, y| {
            (ours.at((x + 1).min(width - 1), y) - ours.at(x.saturating_sub(1), y)) / 2.0
        });
        let down = Plane::new(width, height, |x, y| {
            (ours.at(x, (y + 1).min(height - 1)) - ours.at(x, y.saturating_sub(1))) / 2.0
        });
        for _ in 0..12 {
            let lens = *self;
            let (matrix, right) = (0..height)
                .into_par_iter()
                .map(|y| {
                    let mut matrix = [[0f64; 5]; 5];
                    let mut right = [0f64; 5];
                    for x in 0..width {
                        let (from_x, from_y, square) =
                            lens.origin([width, height], x as f32, y as f32);
                        let missing = theirs.at(x, y) - ours.sample(from_x, from_y);
                        let slope_x = across.sample(from_x, from_y);
                        let slope_y = down.sample(from_x, from_y);
                        let outwards =
                            slope_x * (x as f32 - middle_x) + slope_y * (y as f32 - middle_y);
                        let slopes = [
                            outwards,
                            outwards * square,
                            outwards * square * square,
                            slope_x * half,
                            slope_y * half,
                        ];
                        // Things that moved between the photos count less.
                        let weight = 1.0 / (1.0 + missing * missing);
                        for (row, slope) in slopes.iter().enumerate() {
                            for (value, other) in matrix[row].iter_mut().zip(slopes) {
                                *value += (slope * other * weight) as f64;
                            }
                            right[row] += (slope * missing * weight) as f64;
                        }
                    }
                    (matrix, right)
                })
                .reduce(
                    || ([[0.0; 5]; 5], [0.0; 5]),
                    |(mut matrix, mut right), (other_matrix, other_right)| {
                        for (row, other) in matrix.iter_mut().zip(other_matrix) {
                            for (value, other) in row.iter_mut().zip(other) {
                                *value += other;
                            }
                        }
                        for (value, other) in right.iter_mut().zip(other_right) {
                            *value += other;
                        }
                        (matrix, right)
                    },
                );
            let step = solve(matrix, right);
            for (value, step) in self.bend.iter_mut().zip(step) {
                // No lens bends this much, so the photos do not fit.
                *value = (*value + step as f32).clamp(-0.6, 0.6);
            }
            if step.iter().all(|step| step.abs() < 2e-5) {
                break;
            }
        }
        let moved = Plane::new(width, height, |x, y| {
            let (from_x, from_y, _) = self.origin([width, height], x as f32, y as f32);
            ours.sample(from_x, from_y)
        });
        likeness(&moved.values, &theirs.values)
    }

    /// Finds the brightness of the corners. The camera also changed the contrast, but
    /// that does not change which parts are brighter than others.
    fn brighten(&mut self, ours: &Plane, theirs: &Plane) {
        let from = [ours.width, ours.height];
        let longest = from[0].max(from[1]);
        let size = from.map(|side| (side * 150 / longest).max(1));
        let shrink = |plane: &Plane| Plane::shrunk(size, from, |x, y| plane.at(x, y));
        let (ours, theirs) = (shrink(ours), shrink(theirs));
        let pixels: Vec<[f32; 3]> = (0..size[0] * size[1])
            .map(|index| {
                let (x, y) = (index % size[0], index / size[0]);
                let (from_x, from_y, square) = self.origin(size, x as f32, y as f32);
                [ours.sample(from_x, from_y), square, theirs.at(x, y)]
            })
            .collect();
        let mut wanted: Vec<f32> = pixels.iter().map(|pixel| pixel[2]).collect();
        wanted.sort_unstable_by(f32::total_cmp);
        let difference = |gain: [f32; 2]| {
            let lens = Self { gain, ..*self };
            let mut order: Vec<(f32, f32)> = pixels
                .iter()
                .map(|[value, square, theirs]| (value * lens.brightness(*square), *theirs))
                .collect();
            order.sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
            let pairs = order.iter().zip(&wanted);
            pairs
                .map(|((_, theirs), wanted)| (theirs - wanted).abs())
                .sum::<f32>()
        };
        let before = difference([0.0; 2]);
        let (mut best, mut least, mut step) = ([0f32; 2], before, 0.4);
        while step > 0.02 {
            let directions = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
            let next = directions
                .into_par_iter()
                .map(|[a, b]| [best[0] + a as f32 * step, best[1] + b as f32 * step])
                .filter(|gain| {
                    let lens = Self {
                        gain: *gain,
                        ..*self
                    };
                    [0.0625, 0.25, 0.5625, 1.0]
                        .iter()
                        .all(|square| (0.95..4.0).contains(&lens.brightness(*square)))
                })
                .map(|gain| (difference(gain), gain))
                .min_by(|a, b| a.0.total_cmp(&b.0));
            match next {
                Some((value, gain)) if value < least => (least, best) = (value, gain),
                _ => step /= 2.0,
            }
        }
        // Clear corners only: a photo may be dark at its edges for other reasons.
        if least < 0.85 * before && best[0] + best[1] > 0.08 {
            self.gain = best;
        }
    }

    pub fn correct(&self, photo: &Linear) -> Linear {
        let (width, height) = (photo.width, photo.height);
        let bends = self.bend != [0.0; 5];
        let weights = weights();
        let mut pixels = vec![0u16; photo.pixels.len()];
        pixels
            .par_chunks_mut(width * 3)
            .enumerate()
            .for_each(|(y, row)| {
                let unbent = photo.pixels[y * width * 3..].as_chunks::<3>().0;
                for (x, pixel) in row.as_chunks_mut::<3>().0.iter_mut().enumerate() {
                    let (from_x, from_y, square) = self.origin([width, height], x as f32, y as f32);
                    let color = if bends {
                        cubic(photo, &weights, from_x, from_y)
                    } else {
                        unbent[x].map(f32::from)
                    };
                    let gain = self.brightness(square);
                    // The conversion saturates.
                    *pixel = color.map(|value| (value * gain + 0.5) as u16);
                }
            });
        Linear {
            width,
            height,
            pixels,
        }
    }
}

/// Steps between two pixels, which are fine enough to not be seen.
const STEPS: usize = 256;

/// Weights of four neighbours for each step between the middle two: Catmull-Rom, which
/// keeps details sharp.
fn weights() -> [[f32; 4]; STEPS + 1] {
    std::array::from_fn(|step| {
        let t = step as f32 / STEPS as f32;
        let (t2, t3) = (t * t, t * t * t);
        [
            0.5 * (-t3 + 2.0 * t2 - t),
            0.5 * (3.0 * t3 - 5.0 * t2 + 2.0),
            0.5 * (-3.0 * t3 + 4.0 * t2 + t),
            0.5 * (t3 - t2),
        ]
    })
}

/// The color between the pixels. Beyond the edges, the last pixel counts.
#[inline]
fn cubic(photo: &Linear, weights: &[[f32; 4]; STEPS + 1], x: f32, y: f32) -> [f32; 3] {
    let (width, height) = (photo.width, photo.height);
    let x = x.clamp(0.0, width as f32 - 1.0);
    let y = y.clamp(0.0, height as f32 - 1.0);
    let (left, top) = (x as usize, y as usize);
    let step = |rest: f32| &weights[(rest * STEPS as f32 + 0.5) as usize];
    let (across, down) = (step(x - left as f32), step(y - top as f32));

    // Four pixels with three colors at once, which the processor adds up in parallel.
    let mut sums = [0f32; 12];
    let inside = left > 0 && left + 2 < width;
    for (dy, weight) in down.iter().enumerate() {
        let row = (top + dy).saturating_sub(1).min(height - 1) * width;
        let four: [u16; 12] = if inside {
            let at = (row + left - 1) * 3;
            *photo.pixels[at..].first_chunk().expect("inside the photo")
        } else {
            std::array::from_fn(|index| {
                let column = (left + index / 3).saturating_sub(1).min(width - 1);
                photo.pixels[(row + column) * 3 + index % 3]
            })
        };
        for (sum, value) in sums.iter_mut().zip(four) {
            *sum += value as f32 * weight;
        }
    }
    [0, 1, 2].map(|color| {
        sums[color] * across[0]
            + sums[color + 3] * across[1]
            + sums[color + 6] * across[2]
            + sums[color + 9] * across[3]
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Brightness of a scene with details everywhere, at a distance from the middle.
    fn scene(x: f32, y: f32) -> f32 {
        let waves = (x * 23.0).sin() * (y * 19.0).cos() + (x * 7.0 + y * 11.0).sin();
        0.2 + 0.07 * waves
            + if (x * 9.0).fract().abs() < 0.3 {
                0.05
            } else {
                0.0
            }
    }

    /// The sensor data and the picture of the camera, which corrected them by `lens`.
    fn shot(lens: Lens) -> (Linear, RgbImage) {
        let size = [1200, 800];
        let half = 1200f32.hypot(800.0) / 2.0;
        let place = |x: f32, y: f32| ((x - 599.5) / half, (y - 399.5) / half);
        let picture = RgbImage::from_fn(600, 400, |x, y| {
            let (from_x, from_y, _) = lens.origin(size, x as f32 * 2.0 + 0.5, y as f32 * 2.0 + 0.5);
            let (x, y) = place(from_x, from_y);
            image::Rgb([((scene(x, y) * 1.5).min(1.0).powf(0.45) * 255.0) as u8; 3])
        });
        let mut pixels = Vec::new();
        for y in 0..size[1] {
            for x in 0..size[0] {
                let (at_x, at_y) = place(x as f32, y as f32);
                let square = at_x * at_x + at_y * at_y;
                let value = scene(at_x, at_y) / lens.brightness(square);
                pixels.extend([(value * 65535.0) as u16; 3]);
            }
        }
        let photo = Linear {
            width: size[0],
            height: size[1],
            pixels,
        };
        (photo, picture)
    }

    #[test]
    fn bent_lines_are_found() {
        let real = Lens {
            bend: [-0.01, -0.05, -0.02, 0.0, 0.0],
            gain: [0.0; 2],
        };
        let (photo, picture) = shot(real);
        let found = Lens::find(&photo, &picture).unwrap();
        for corner in [[0.0, 0.0], [1199.0, 799.0], [900.0, 100.0]] {
            let (x, y, _) = found.origin([1200, 800], corner[0], corner[1]);
            let (real_x, real_y, _) = real.origin([1200, 800], corner[0], corner[1]);
            assert!((x - real_x).hypot(y - real_y) < 2.0, "{found:?}");
        }
        let corrected = found.correct(&photo);
        assert_eq!((corrected.width, corrected.height), (1200, 800));
    }

    #[test]
    fn dark_corners_are_found() {
        let real = Lens {
            bend: [0.0; 5],
            gain: [0.6, 0.4],
        };
        let (photo, picture) = shot(real);
        let found = Lens::find(&photo, &picture).unwrap();
        assert!((found.brightness(1.0) - 2.0).abs() < 0.25, "{found:?}");
        assert_eq!(found.bend, [0.0; 5]);
    }

    #[test]
    fn good_lenses_stay_as_they_are() {
        let (photo, picture) = shot(Lens::default());
        assert!(Lens::find(&photo, &picture).is_none());
        // Nor is anything concluded from another photo.
        let other = RgbImage::from_fn(600, 400, |x, y| image::Rgb([(x * y % 251) as u8; 3]));
        assert!(Lens::find(&photo, &other).is_none());
    }
}
