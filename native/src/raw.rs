//! Develops RAW photos: from the values of the sensor to an image.
//!
//! `Linear` holds what the sensor saw, before any decision about brightness and
//! contrast. `Curve` makes a photo of it that is as bright as the one of the camera.

use image::RgbImage;
use rayon::prelude::*;

/// Rows that one processor core handles at a time. A multiple of the size of all color
/// patterns, like the padding.
const BAND: usize = 60;
/// Pixels around a band that its calculations look at.
const PAD: usize = 6;

/// Linear RGB with 16 bits per color, upright.
///
/// The primaries are those of Rec. 2020, the white point is D65, and the white balance
/// is that of the camera. 65535 is the brightest value the sensor can tell apart, so
/// medium gray is far below the middle.
pub struct Linear {
    pub width: usize,
    pub height: usize,
    pub pixels: Vec<u16>,
}

/// How to read the values of a sensor.
pub struct Sensor {
    /// Values per row, including those outside of the photo.
    pub stride: usize,
    /// The photo within the values: left, top, width, height.
    pub area: [usize; 4],
    /// 0, 1, 2 for red, green, blue: a square of 2 or 6, repeated from the corner of
    /// `area`.
    pub pattern: Vec<u8>,
    pub black: [f32; 3],
    pub white: f32,
    pub balance: [f32; 3],
    /// From balanced colors of the camera to linear Rec. 2020.
    pub matrix: [[f32; 3]; 3],
}

impl Linear {
    pub fn from_mosaic(values: &[u16], sensor: &Sensor) -> Result<Self, String> {
        let [left, top, width, height] = sensor.area;
        let period = match sensor.pattern.len() {
            4 => 2,
            36 => 6,
            _ => return Err("unsupported color pattern".into()),
        };
        if width < 16
            || height < 16
            || left + width > sensor.stride
            || (top + height) * sensor.stride > values.len()
            || sensor.pattern.iter().any(|color| *color > 2)
        {
            return Err("the photo is not within the values".into());
        }
        let smallest = sensor.balance.iter().copied().fold(f32::MAX, f32::min);
        if smallest <= 0.0 || !sensor.balance.iter().all(|gain| gain.is_finite()) {
            return Err("invalid white balance".into());
        }
        // Everything beyond the brightest common value would turn pink.
        let gains: [f32; 3] = std::array::from_fn(|c| {
            sensor.balance[c] / smallest / (sensor.white - sensor.black[c]).max(1.0)
        });

        let mut pixels = vec![0u16; width * height * 3];
        pixels
            .par_chunks_mut(BAND * width * 3)
            .enumerate()
            .for_each_init(Planes::default, |planes, (index, out)| {
                let rows = out.len() / (width * 3);
                planes.load(values, sensor, period, index * BAND, rows, &gains);
                if period == 2 {
                    planes.green_bayer();
                } else {
                    planes.green_xtrans();
                }
                planes.write(period, &sensor.matrix, out);
            });
        Ok(Self {
            width,
            height,
            pixels,
        })
    }

    /// Turns by the number that LibRaw gives: 3, 5 and 6 for a half turn and a quarter
    /// turn to the left and to the right.
    pub fn upright(self, flip: u8) -> Self {
        let (width, height) = (self.width, self.height);
        let (new_width, new_height) = match flip {
            3 => (width, height),
            5 | 6 => (height, width),
            _ => return self,
        };
        let mut pixels = vec![0u16; self.pixels.len()];
        pixels
            .par_chunks_mut(new_width * 3)
            .enumerate()
            .for_each(|(y, row)| {
                for (x, pixel) in row.as_chunks_mut::<3>().0.iter_mut().enumerate() {
                    let (from_x, from_y) = match flip {
                        3 => (width - 1 - x, height - 1 - y),
                        5 => (width - 1 - y, x),
                        _ => (y, height - 1 - x),
                    };
                    let from = (from_y * width + from_x) * 3;
                    pixel.copy_from_slice(&self.pixels[from..from + 3]);
                }
            });
        Self {
            width: new_width,
            height: new_height,
            pixels,
        }
    }
}

/// The part of the photo that one processor core works on.
#[derive(Default)]
struct Planes {
    width: usize,
    height: usize,
    values: Vec<f32>,
    green: Vec<f32>,
    /// Red or blue minus green where it was measured, otherwise zero.
    difference: Vec<f32>,
    colors: Vec<u8>,
}

impl Planes {
    fn load(
        &mut self,
        source: &[u16],
        sensor: &Sensor,
        period: usize,
        first_row: usize,
        rows: usize,
        gains: &[f32; 3],
    ) {
        let [left, top, width, height] = sensor.area;
        self.width = width + 2 * PAD;
        self.height = rows + 2 * PAD;
        let size = self.width * self.height;
        self.values.resize(size, 0.0);
        self.green.resize(size, 0.0);
        self.difference.resize(size, 0.0);
        self.colors.resize(size, 0);
        // Beyond the edge, the photo goes on with pixels of the same colors.
        // `position` counts from the padding, which is a multiple of both periods.
        let inside = |position: usize, length: usize| -> usize {
            if position < PAD {
                let missing = PAD - position;
                missing.next_multiple_of(period) - missing
            } else if position - PAD < length {
                position - PAD
            } else {
                let excess = position - PAD - length + 1;
                position - PAD - excess.next_multiple_of(period)
            }
        };
        for y in 0..self.height {
            let row = inside(first_row + y, height);
            let line = &source[(top + row) * sensor.stride + left..][..width];
            let black = sensor.black;
            let pattern = &sensor.pattern[(row % period) * period..][..period];
            let values = &mut self.values[y * self.width..][..self.width];
            let colors = &mut self.colors[y * self.width..][..self.width];
            let mut put = |x: usize, column: usize| {
                let color = pattern[column % period] as usize;
                colors[x] = color as u8;
                values[x] = ((line[column] as f32 - black[color]) * gains[color]).clamp(0.0, 1.0);
            };
            for x in (0..PAD).chain(PAD + width..2 * PAD + width) {
                put(x, inside(x, width));
            }
            for column in 0..width {
                put(PAD + column, column);
            }
        }
    }

    /// Green where red or blue was measured, along the direction with less change.
    fn green_bayer(&mut self) {
        let w = self.width;
        let v = &self.values;
        self.green.copy_from_slice(v);
        for y in 3..self.height - 3 {
            let first = 3 + (self.colors[y * w + 3] == 1) as usize;
            for x in (first..w - 3).step_by(2) {
                let at = y * w + x;
                let here = v[at];
                let estimate = |step: usize| {
                    let (a, b) = (v[at - step], v[at + step]);
                    let bend = 2.0 * here - v[at - 2 * step] - v[at + 2 * step];
                    let change = (a - b).abs()
                        + bend.abs()
                        + 0.5 * ((v[at - 3 * step] - a).abs() + (v[at + 3 * step] - b).abs());
                    ((a + b) * 0.5 + bend * 0.25, change)
                };
                let (across, change_across) = estimate(1);
                let (down, change_down) = estimate(w);
                let (wa, wd) = (
                    1.0 / (change_across * change_across + 1e-6),
                    1.0 / (change_down * change_down + 1e-6),
                );
                let green = (across * wa + down * wd) / (wa + wd);
                let near = [v[at - 1], v[at + 1], v[at - w], v[at + w]];
                let low = near.iter().copied().fold(f32::MAX, f32::min);
                let high = near.iter().copied().fold(0.0, f32::max);
                self.green[at] = green.clamp(low * 0.8, (high * 1.2).min(1.0));
            }
        }
    }

    /// Green where red or blue was measured, more from the directions with less change.
    fn green_xtrans(&mut self) {
        // The position of the nearest green on both sides, and its share, for four
        // directions. It depends only on the place within the pattern.
        let w = self.width as isize;
        let pairs: [Vec<[(isize, f32); 2]>; 36] = std::array::from_fn(|phase| {
            let (y, x) = (phase / 6 + 6, phase % 6 + 6);
            let color = |step: isize| self.colors[(y * self.width + x).wrapping_add_signed(step)];
            if color(0) == 1 {
                return Vec::new();
            }
            [(1, 1.0f32), (w, 1.0), (w + 1, 0.5), (w - 1, 0.5)]
                .into_iter()
                .filter_map(|(step, reach)| {
                    // In a row, it is up to two away.
                    let find = |sign| (1..=2).find(|n| color(sign * n * step) == 1);
                    let (before, after) = (find(-1)?, find(1)?);
                    let share = |other: isize| other as f32 / (before + after) as f32;
                    let weight = reach / (before + after) as f32;
                    Some([(-before * step, share(after)), (after * step, weight)])
                })
                .collect()
        });
        let v = &self.values;
        self.green.copy_from_slice(v);
        for y in 3..self.height - 3 {
            for x in 3..self.width - 3 {
                let near = &pairs[y % 6 * 6 + x % 6];
                if near.is_empty() {
                    continue;
                }
                let at = y * self.width + x;
                let (mut sum, mut weights) = (0.0, 0.0);
                for [(before, share), (after, reach)] in near {
                    let a = v[at.wrapping_add_signed(*before)];
                    let b = v[at.wrapping_add_signed(*after)];
                    let change = a - b;
                    let weight = reach / (change * change + 1e-5);
                    sum += (a * share + b * (1.0 - share)) * weight;
                    weights += weight;
                }
                self.green[at] = sum / weights;
            }
        }
    }

    /// Red and blue follow green, so only their distance to it is interpolated.
    fn write(&mut self, period: usize, matrix: &[[f32; 3]; 3], out: &mut [u16]) {
        let w = self.width;
        for ((difference, value), green) in self
            .difference
            .iter_mut()
            .zip(&self.values)
            .zip(&self.green)
        {
            *difference = value - green;
        }
        // Where red and blue were measured around each place within the pattern.
        let reach = if period == 2 { 1 } else { 2 };
        let near: Vec<[Vec<(isize, f32)>; 2]> = (0..period * period)
            .map(|phase| {
                let at = (phase / period + PAD) * w + phase % period + PAD;
                [0, 2].map(|color| {
                    if self.colors[at] == color {
                        return vec![(0, 1.0)];
                    }
                    (-reach..=reach)
                        .flat_map(|dy: isize| (-reach..=reach).map(move |dx: isize| (dy, dx)))
                        .map(|(dy, dx)| {
                            (dy * w as isize + dx, WEIGHTS[(dy * dy + dx * dx) as usize])
                        })
                        .filter(|(step, _)| self.colors[at.wrapping_add_signed(*step)] == color)
                        .collect()
                })
            })
            .collect();
        let (values, differences) = (&self.green, &self.difference);
        let photo_width = w - 2 * PAD;
        for (row, line) in out.chunks_mut(photo_width * 3).enumerate() {
            let near = &near[row % period * period..][..period];
            let start = (row + PAD) * w + PAD;
            for (column, pixel) in line.as_chunks_mut::<3>().0.iter_mut().enumerate() {
                let at = start + column;
                let green = values[at];
                let [red, blue] = near[column % period].each_ref().map(|near| {
                    let (mut sum, mut weights) = (0.0, 0.0);
                    for (step, weight) in near {
                        let from = at.wrapping_add_signed(*step);
                        // Less from beyond an edge.
                        let weight = weight / ((values[from] - green).abs() + 0.02);
                        sum += differences[from] * weight;
                        weights += weight;
                    }
                    green + sum / weights
                });
                for (value, factors) in pixel.iter_mut().zip(matrix) {
                    let sum = factors[0] * red + factors[1] * green + factors[2] * blue;
                    // The conversion saturates.
                    *value = (sum * 65535.0 + 0.5) as u16;
                }
            }
        }
    }
}

/// By the square of the distance.
const WEIGHTS: [f32; 9] = [1.0, 0.61, 0.37, 0.0, 0.14, 0.08, 0.0, 0.0, 0.02];

/// From linear Rec. 2020 to linear sRGB.
const TO_SRGB: [[f32; 3]; 3] = [
    [1.6605, -0.5876, -0.0728],
    [-0.1246, 1.1329, -0.0083],
    [-0.0182, -0.1006, 1.1187],
];

fn to_srgb(pixel: &[u16; 3]) -> [u16; 3] {
    let [r, g, b] = pixel.map(|value| value as f32);
    TO_SRGB.map(|row| (row[0] * r + row[1] * g + row[2] * b + 0.5) as u16)
}

fn encoded(linear: f32) -> f32 {
    if linear <= 0.003_130_8 {
        linear * 12.92
    } else {
        1.055 * linear.powf(1.0 / 2.4) - 0.055
    }
}

/// Decides how bright each linear value is in the photo. Works on linear sRGB and
/// returns values that are ready to be shown.
pub struct Curve {
    /// Pairs of the usual brightness and the wanted one, from 0 to 1.
    points: Vec<[f32; 2]>,
}

impl Curve {
    /// Brighter than the sensor saw it, with soft highlights, like most cameras do it.
    pub fn standard() -> Self {
        Self {
            points: vec![
                [0.0, 0.0],
                [0.1, 0.1],
                [0.25, 0.33],
                [0.4, 0.56],
                [0.55, 0.75],
                [0.7, 0.88],
                [0.85, 0.96],
                [1.0, 1.0],
            ],
        }
    }

    /// Makes the photo as bright as `reference`, the picture of the camera.
    pub fn like(photo: &Linear, reference: &RgbImage) -> Self {
        const POINTS: usize = 48;
        let mut seen = small(photo);
        let mut wanted: Vec<u8> = reference.as_raw().clone();
        if seen.len() < 3000 || wanted.len() < 3000 {
            return Self::standard();
        }
        seen.sort_unstable();
        wanted.sort_unstable();
        let mut points = vec![[0.0f32, 0.0f32]];
        for index in 1..POINTS {
            let share = index as f32 / POINTS as f32;
            // More points at both ends, where there are few pixels.
            let share = share * share * (3.0 - 2.0 * share);
            let pick = |length: usize| (share * (length - 1) as f32) as usize;
            let from = encoded(seen[pick(seen.len())] as f32 / 65535.0);
            let to = wanted[pick(wanted.len())] as f32 / 255.0;
            let [last_from, last_to] = points[points.len() - 1];
            // Areas of one color say nothing about the values in between.
            if from - last_from < 0.015 || from > 0.985 {
                continue;
            }
            // Neither flat nor steep, which would look posterized.
            let slope = ((to - last_to) / (from - last_from)).clamp(0.15, 4.0);
            points.push([from, (last_to + slope * (from - last_from)).min(1.0)]);
        }
        if points.len() < 4 {
            return Self::standard();
        }
        points.push([1.0, 1.0]);
        for _ in 0..2 {
            let before = points.clone();
            for index in 1..points.len() - 1 {
                let near = (before[index - 1][1] + before[index + 1][1]) / 2.0;
                points[index][1] = (before[index][1] + near) / 2.0;
            }
        }
        Self { points }
    }

    fn table<T: Copy + Default + Send>(&self, finish: impl Fn(f32) -> T) -> Vec<T> {
        let mut segment = 0;
        (0..=u16::MAX)
            .map(|value| {
                let from = encoded(value as f32 / 65535.0);
                while segment + 2 < self.points.len() && from > self.points[segment + 1][0] {
                    segment += 1;
                }
                let ([x0, y0], [x1, y1]) = (self.points[segment], self.points[segment + 1]);
                finish((y0 + (y1 - y0) * (from - x0) / (x1 - x0)).clamp(0.0, 1.0))
            })
            .collect()
    }

    /// The photo as a binary PPM file with 8 or 16 bits per color, in sRGB.
    pub fn apply(&self, photo: &Linear, deep: bool) -> Vec<u8> {
        let maximum = if deep { 65535 } else { 255 };
        let mut file = format!("P6 {} {} {maximum}\n", photo.width, photo.height).into_bytes();
        let start = file.len();
        let depth = if deep { 2 } else { 1 };
        file.resize(start + photo.pixels.len() * depth, 0);
        let row = photo.width * 3;
        let rows = file[start..]
            .par_chunks_mut(row * depth)
            .zip(photo.pixels.par_chunks(row));
        if deep {
            let table = self.table(|value| ((value * 65535.0 + 0.5) as u16).to_be_bytes());
            rows.for_each(|(out, line)| {
                let pixels = out.as_chunks_mut::<6>().0.iter_mut();
                for (out, pixel) in pixels.zip(line.as_chunks::<3>().0) {
                    let color = to_srgb(pixel).map(|value| table[value as usize]);
                    out.copy_from_slice(color.as_flattened());
                }
            });
        } else {
            let table = self.table(|value| (value * 255.0 + 0.5) as u8);
            rows.for_each(|(out, line)| {
                let pixels = out.as_chunks_mut::<3>().0.iter_mut();
                for (out, pixel) in pixels.zip(line.as_chunks::<3>().0) {
                    *out = to_srgb(pixel).map(|value| table[value as usize]);
                }
            });
        }
        file
    }
}

/// Averages of squares all over the photo, in linear sRGB.
fn small(photo: &Linear) -> Vec<u16> {
    const COLUMNS: usize = 400;
    let step = (photo.width.max(photo.height) / COLUMNS).max(1);
    let side = step.min(6);
    (0..photo.height / step)
        .into_par_iter()
        .flat_map_iter(|y| {
            (0..photo.width / step).flat_map(move |x| {
                let mut sums = [0u32; 3];
                for dy in 0..side {
                    let at = ((y * step + dy) * photo.width + x * step) * 3;
                    for pixel in photo.pixels[at..at + side * 3].as_chunks::<3>().0 {
                        for (sum, value) in sums.iter_mut().zip(pixel) {
                            *sum += *value as u32;
                        }
                    }
                }
                to_srgb(&sums.map(|sum| (sum / (side * side) as u32) as u16))
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const XTRANS: [&str; 6] = ["GGRGGB", "GGBGGR", "BRGRBG", "GGBGGR", "GGRGGB", "RBGBRG"];
    const NEUTRAL: [[f32; 3]; 3] = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];

    fn develop(pattern: &str, scene: impl Fn(usize, usize) -> [f32; 3]) -> Linear {
        let (width, height) = (150, 131);
        let pattern: Vec<u8> = pattern
            .chars()
            .map(|color| "RGB".find(color).unwrap() as u8)
            .collect();
        let period = pattern.len().isqrt();
        let balance = [2.0, 1.0, 1.5];
        // Three values on the left and two rows above do not belong to the photo.
        let stride = width + 3;
        let mut values = vec![9999; stride * (height + 2)];
        for y in 0..height {
            for x in 0..width {
                let color = pattern[(y % period) * period + x % period] as usize;
                let value = scene(x, y)[color] / balance[color];
                values[(y + 2) * stride + x + 3] = (100.0 + value * 10000.0).round() as u16;
            }
        }
        let sensor = Sensor {
            stride,
            area: [3, 2, width, height],
            pattern,
            black: [100.0; 3],
            white: 10100.0,
            balance,
            matrix: NEUTRAL,
        };
        Linear::from_mosaic(&values, &sensor).unwrap()
    }

    #[test]
    fn colors_are_found_up_to_the_edges() {
        for pattern in ["RGGB", "GBRG", &XTRANS.concat()] {
            let photo = develop(pattern, |_, _| [0.6, 0.3, 0.12]);
            assert_eq!((photo.width, photo.height), (150, 131));
            for pixel in photo.pixels.as_chunks::<3>().0 {
                for (value, wanted) in pixel.iter().zip([0.6, 0.3, 0.12]) {
                    assert!((*value as f32 / 65535.0 - wanted).abs() < 0.002);
                }
            }
        }
    }

    #[test]
    fn edges_have_no_false_colors() {
        for pattern in ["RGGB", &XTRANS.concat()] {
            let photo = develop(pattern, |x, _| [if x < 75 { 0.1 } else { 0.6 }; 3]);
            for (index, pixel) in photo.pixels.as_chunks::<3>().0.iter().enumerate() {
                let [r, g, b] = pixel.map(|value| value as f32 / 65535.0);
                assert!(
                    (r - g).abs().max((b - g).abs()) < 0.08,
                    "{index}: {pixel:?}"
                );
            }
        }
    }

    #[test]
    fn invalid_sensors_are_errors() {
        let sensor = |area, balance| Sensor {
            stride: 100,
            area,
            pattern: vec![0, 1, 1, 2],
            black: [0.0; 3],
            white: 100.0,
            balance,
            matrix: NEUTRAL,
        };
        let values = vec![0; 100 * 100];
        for wrong in [
            sensor([1, 0, 100, 100], [1.0; 3]),
            sensor([0, 1, 100, 100], [1.0; 3]),
            sensor([0, 0, 100, 100], [0.0, 1.0, 1.0]),
            sensor([0, 0, 100, 100], [f32::NAN, 1.0, 1.0]),
        ] {
            assert!(Linear::from_mosaic(&values, &wrong).is_err());
        }
    }
}
