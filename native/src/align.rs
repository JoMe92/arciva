//! Finds out how the camera was turned between photos of the same scene.
//!
//! Corners of one photo are looked up in the others. They are described by comparisons
//! of brightness, which stay the same if a photo is darker or brighter.

use image::RgbImage;
use rayon::prelude::*;

pub type Vector = [f64; 3];
pub type Matrix = [Vector; 3];

pub const IDENTITY: Matrix = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];

/// Half the side of the square that describes a corner.
const PATCH: i32 = 24;
const CELL: usize = 48;
const CORNERS_PER_CELL: usize = 6;
/// Different bits of 256. By chance it would be about 128.
const MAX_DIFFERENCE: u32 = 72;
/// In pixels of the small photos. A hand moves the camera a little as well.
const MAX_ERROR: f64 = 3.0;
const MIN_INLIERS: usize = 16;
const ROUNDS: usize = 600;

pub struct Features {
    /// From the center of the photo.
    points: Vec<[f32; 2]>,
    words: Vec<[u64; 4]>,
}

/// Where two photos have the same corner, from their centers.
pub type Match = ([f64; 2], [f64; 2]);

/// Corners that two photos share.
pub struct Pair {
    pub first: usize,
    pub second: usize,
    pub points: Vec<Match>,
}

pub fn dot(a: Vector, b: Vector) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

pub fn cross(a: Vector, b: Vector) -> Vector {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

pub fn unit(a: Vector) -> Vector {
    let length = dot(a, a).sqrt().max(1e-12);
    a.map(|value| value / length)
}

pub fn apply(m: &Matrix, v: Vector) -> Vector {
    [dot(m[0], v), dot(m[1], v), dot(m[2], v)]
}

pub fn transposed(m: &Matrix) -> Matrix {
    std::array::from_fn(|row| std::array::from_fn(|column| m[column][row]))
}

pub fn product(a: &Matrix, b: &Matrix) -> Matrix {
    let b = transposed(b);
    std::array::from_fn(|row| std::array::from_fn(|column| dot(a[row], b[column])))
}

/// The rotation around `axis` by its length.
fn rotation(axis: Vector) -> Matrix {
    let angle = dot(axis, axis).sqrt();
    if angle < 1e-12 {
        return IDENTITY;
    }
    let [x, y, z] = unit(axis);
    let (sin, cos) = angle.sin_cos();
    let rest = 1.0 - cos;
    [
        [
            cos + x * x * rest,
            x * y * rest - z * sin,
            x * z * rest + y * sin,
        ],
        [
            y * x * rest + z * sin,
            cos + y * y * rest,
            y * z * rest - x * sin,
        ],
        [
            z * x * rest - y * sin,
            z * y * rest + x * sin,
            cos + z * z * rest,
        ],
    ]
}

/// The mean of the square around each pixel.
pub fn blurred(source: &[f32], width: usize, height: usize, radius: usize) -> Vec<f32> {
    let line = |from: &dyn Fn(usize) -> f32, length: usize, to: &mut dyn FnMut(usize, f32)| {
        let at = |i: isize| from(i.clamp(0, length as isize - 1) as usize) as f64;
        let reach = radius as isize;
        let mut sum: f64 = (-reach..=reach).map(at).sum();
        for i in 0..length as isize {
            to(i as usize, (sum / (2 * radius + 1) as f64) as f32);
            sum += at(i + reach + 1) - at(i - reach);
        }
    };
    let mut rows = vec![0.0; source.len()];
    rows.par_chunks_mut(width)
        .zip(source.par_chunks(width))
        .for_each(|(to, from)| line(&|x| from[x], width, &mut |x, value| to[x] = value));
    // Turned, so that the columns lie next to each other in memory.
    let mut columns = vec![0.0; source.len()];
    columns
        .par_chunks_mut(height)
        .enumerate()
        .for_each(|(x, to)| {
            line(&|y| rows[y * width + x], height, &mut |y, value| {
                to[y] = value
            })
        });
    rows.par_chunks_mut(width)
        .enumerate()
        .for_each(|(y, to)| (0..width).for_each(|x| to[x] = columns[x * height + y]));
    rows
}

/// Brightness compared with the surroundings, so that the exposure does not matter.
fn normalized(photo: &RgbImage) -> Vec<f32> {
    let (width, height) = (photo.width() as usize, photo.height() as usize);
    let light: Vec<f32> = photo
        .as_raw()
        .par_chunks_exact(3)
        .map(|p| (6.0 + 0.3 * p[0] as f32 + 0.59 * p[1] as f32 + 0.11 * p[2] as f32).ln())
        .collect();
    let light = blurred(&light, width, height, 1);
    let mean = blurred(&light, width, height, 15);
    let squares: Vec<f32> = light.iter().map(|value| value * value).collect();
    let squares = blurred(&squares, width, height, 15);
    light
        .iter()
        .zip(&mean)
        .zip(&squares)
        // The constant keeps noise in even areas small.
        .map(|((value, mean), square)| (value - mean) / (square - mean * mean + 4e-4).sqrt())
        .collect()
}

/// How similar two photos of the same size are, whatever their exposure is. At most 1.
pub fn likeness(a: &RgbImage, b: &RgbImage) -> f32 {
    if a.dimensions() != b.dimensions() {
        return 0.0;
    }
    let (a, b) = (normalized(a), normalized(b));
    let (mut both, mut first, mut second) = (0.0f64, 0.0f64, 0.0f64);
    for (a, b) in a.iter().zip(&b) {
        // White and black areas of one photo say nothing about the other.
        if a.abs() > 0.2 && b.abs() > 0.2 {
            both += (a * b) as f64;
            first += (a * a) as f64;
            second += (b * b) as f64;
        }
    }
    (both / (first * second).sqrt().max(1e-9)) as f32
}

/// Always the same numbers, so that a photo is merged the same way every time.
struct Random(u64);

impl Random {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }

    fn below(&mut self, limit: usize) -> usize {
        (self.next() >> 16) as usize % limit
    }
}

/// The places around a corner whose brightness is compared.
fn comparisons() -> Vec<[i32; 4]> {
    let mut random = Random(0x9E37_79B9_7F4A_7C15);
    // The sum of four numbers is near the middle more often than far away.
    let mut place = || {
        let sum: usize = (0..4).map(|_| random.below(PATCH as usize / 2 + 1)).sum();
        (sum as i32 - PATCH).clamp(-PATCH + 1, PATCH - 1)
    };
    (0..256)
        .map(|_| [place(), place(), place(), place()])
        .collect()
}

pub fn features(photo: &RgbImage) -> Features {
    let (width, height) = (photo.width() as usize, photo.height() as usize);
    let border = PATCH as usize + 2;
    if width <= 2 * border + 2 || height <= 2 * border + 2 {
        return Features {
            points: vec![],
            words: vec![],
        };
    }
    let light = normalized(photo);
    let gradient = |product: fn(f32, f32) -> f32| -> Vec<f32> {
        let values: Vec<f32> = (0..light.len())
            .into_par_iter()
            .map(|i| {
                let (x, y) = (i % width, i / width);
                if x == 0 || y == 0 || x + 1 == width || y + 1 == height {
                    return 0.0;
                }
                product(
                    light[i + 1] - light[i - 1],
                    light[i + width] - light[i - width],
                )
            })
            .collect();
        blurred(&values, width, height, 2)
    };
    let (xx, yy, xy) = (
        gradient(|x, _| x * x),
        gradient(|_, y| y * y),
        gradient(|x, y| x * y),
    );
    // Large where the photo changes in all directions.
    let corner: Vec<f32> = (0..light.len())
        .into_par_iter()
        .map(|i| xx[i] * yy[i] - xy[i] * xy[i] - 0.05 * (xx[i] + yy[i]).powi(2))
        .collect();

    let (columns, rows) = (width.div_ceil(CELL), height.div_ceil(CELL));
    let found: Vec<(usize, usize)> = (0..columns * rows)
        .into_par_iter()
        .flat_map_iter(|cell| {
            let (left, top) = (cell % columns * CELL, cell / columns * CELL);
            let mut best: Vec<(f32, usize, usize)> = Vec::new();
            for y in top.max(border)..(top + CELL).min(height - border) {
                for x in left.max(border)..(left + CELL).min(width - border) {
                    let i = y * width + x;
                    let value = corner[i];
                    let highest = value > 1e-5
                        && (y - 2..=y + 2).all(|v| {
                            (x - 2..=x + 2).all(|u| {
                                let other = v * width + u;
                                corner[other] < value || other == i || {
                                    corner[other] == value && other > i
                                }
                            })
                        });
                    if highest {
                        best.push((value, x, y));
                    }
                }
            }
            best.sort_by(|a, b| b.0.total_cmp(&a.0));
            best.truncate(CORNERS_PER_CELL);
            best.into_iter().map(|(_, x, y)| (x, y))
        })
        .collect();

    let smooth = blurred(&light, width, height, 2);
    let tests = comparisons();
    let words = found
        .par_iter()
        .map(|&(x, y)| {
            let at = |dx: i32, dy: i32| {
                smooth[(y as i32 + dy) as usize * width + (x as i32 + dx) as usize]
            };
            let mut words = [0u64; 4];
            for (bit, &[ax, ay, bx, by]) in tests.iter().enumerate() {
                if at(ax, ay) < at(bx, by) {
                    words[bit / 64] |= 1 << (bit % 64);
                }
            }
            words
        })
        .collect();
    let points = found
        .iter()
        .map(|&(x, y)| {
            let i = y * width + x;
            // The top of a parabola through the neighbours, for parts of a pixel.
            let top = |before: f32, here: f32, after: f32| {
                let bend = before - 2.0 * here + after;
                if bend < 0.0 {
                    (0.5 * (before - after) / bend).clamp(-0.5, 0.5)
                } else {
                    0.0
                }
            };
            [
                x as f32 + 0.5 - width as f32 / 2.0 + top(corner[i - 1], corner[i], corner[i + 1]),
                y as f32 + 0.5 - height as f32 / 2.0
                    + top(corner[i - width], corner[i], corner[i + width]),
            ]
        })
        .collect();
    Features { points, words }
}

fn difference(a: &[u64; 4], b: &[u64; 4]) -> u32 {
    a.iter().zip(b).map(|(a, b)| (a ^ b).count_ones()).sum()
}

/// The most similar corner for each one, if no other is nearly as similar.
fn nearest(from: &Features, to: &Features) -> Vec<Option<usize>> {
    from.words
        .par_iter()
        .map(|word| {
            let (mut best, mut second, mut index) = (u32::MAX, u32::MAX, 0);
            for (i, other) in to.words.iter().enumerate() {
                let distance = difference(word, other);
                if distance < best {
                    (second, best, index) = (best, distance, i);
                } else if distance < second {
                    second = distance;
                }
            }
            (best <= MAX_DIFFERENCE && (best as f32) < 0.85 * second as f32).then_some(index)
        })
        .collect()
}

fn matches(a: &Features, b: &Features) -> Vec<Match> {
    let back = nearest(b, a);
    nearest(a, b)
        .into_iter()
        .enumerate()
        .filter_map(|(i, j)| {
            let j = j?;
            (back[j] == Some(i))
                .then(|| (a.points[i].map(|v| v as f64), b.points[j].map(|v| v as f64)))
        })
        .collect()
}

fn ray([x, y]: [f64; 2], focal: f64) -> Vector {
    unit([x / focal, y / focal, 1.0])
}

/// How far a corner of the first photo is from where the second photo has it.
fn error(turn: &Matrix, a: Vector, b: [f64; 2], focal: f64) -> f64 {
    let [x, y, z] = apply(turn, a);
    if z <= 0.05 {
        return f64::MAX;
    }
    (x / z * focal - b[0]).hypot(y / z * focal - b[1])
}

/// The turn that brings two directions onto two others.
fn turn_between(from: [Vector; 2], to: [Vector; 2]) -> Option<Matrix> {
    let frame = |[a, b]: [Vector; 2]| {
        let normal = cross(a, b);
        // Two corners next to each other say little.
        (dot(normal, normal) > 1e-4).then(|| {
            let normal = unit(normal);
            transposed(&[a, normal, cross(a, normal)])
        })
    };
    Some(product(&frame(to)?, &transposed(&frame(from)?)))
}

/// The turn that most matches agree on, and these matches.
fn agree(matches: &[Match], focals: (f64, f64)) -> (Matrix, Vec<Match>) {
    if matches.len() < 2 {
        return (IDENTITY, vec![]);
    }
    let rays: Vec<(Vector, Vector)> = matches
        .iter()
        .map(|&(a, b)| (ray(a, focals.0), ray(b, focals.1)))
        .collect();
    let mut random = Random(0x1234_5678_9ABC_DEF1);
    let samples: Vec<(usize, usize)> = (0..ROUNDS)
        .map(|_| (random.below(rays.len()), random.below(rays.len())))
        .collect();
    let fits = |turn: &Matrix, i: usize| error(turn, rays[i].0, matches[i].1, focals.1) < MAX_ERROR;
    let best = samples
        .par_iter()
        .filter_map(|&(i, j)| {
            let turn = turn_between([rays[i].0, rays[j].0], [rays[i].1, rays[j].1])?;
            Some(((0..rays.len()).filter(|&i| fits(&turn, i)).count(), turn))
        })
        .reduce(|| (0, IDENTITY), |a, b| if b.0 > a.0 { b } else { a });
    let inliers = (0..rays.len())
        .filter(|&i| fits(&best.1, i))
        .map(|i| matches[i])
        .collect();
    (best.1, inliers)
}

pub struct Cameras {
    /// From the view of each camera to the world.
    pub turns: Vec<Matrix>,
    /// In pixels of the small photos.
    pub focals: Vec<f64>,
    pub pairs: Vec<Pair>,
}

/// Focal lengths to try, in long edges, if the photos do not say theirs.
fn usual_focals() -> impl Iterator<Item = f64> {
    (0..16).map(|step| 0.5 * 1.16f64.powi(step))
}

/// Turns of all cameras. `focals` are in pixels; if `known` is false, only their
/// relation is right. The error is the number of a photo that fits none of the others.
pub fn solve(
    photos: &[&Features],
    mut focals: Vec<f64>,
    known: bool,
    long_edge: f64,
) -> Result<Cameras, usize> {
    let count = photos.len();
    let candidates: Vec<(usize, usize, Vec<_>)> = (0..count)
        .flat_map(|i| (i + 1..count).map(move |j| (i, j)))
        .map(|(i, j)| (i, j, matches(photos[i], photos[j])))
        .collect();

    if !known {
        let first = focals[0];
        let trust = |scale: f64| -> usize {
            candidates
                .iter()
                .map(|(i, j, found)| {
                    agree(found, (focals[*i] * scale, focals[*j] * scale))
                        .1
                        .len()
                })
                .sum()
        };
        let best = usual_focals()
            .map(|edges| edges * long_edge / first)
            .map(|scale| (trust(scale), scale))
            .reduce(|a, b| if b.0 > a.0 { b } else { a });
        if let Some((_, scale)) = best {
            focals.iter_mut().for_each(|focal| *focal *= scale);
        }
    }

    let mut links: Vec<(Matrix, Pair)> = candidates
        .into_iter()
        .filter_map(|(first, second, found)| {
            let (turn, points) = agree(&found, (focals[first], focals[second]));
            // Photos that show nothing in common have some matches by chance.
            (points.len() >= MIN_INLIERS && points.len() as f64 > 6.0 + 0.22 * found.len() as f64)
                .then_some((
                    turn,
                    Pair {
                        first,
                        second,
                        points,
                    },
                ))
        })
        .collect();
    links.sort_by_key(|(_, pair)| std::cmp::Reverse(pair.points.len()));

    // From photo to photo, over the best matches first.
    let mut turns: Vec<Option<Matrix>> = vec![None; count];
    turns[links.first().map_or(0, |(_, pair)| pair.first)] = Some(IDENTITY);
    loop {
        let next =
            links.iter().find_map(
                |(turn, pair)| match (&turns[pair.first], &turns[pair.second]) {
                    (Some(first), None) => Some((pair.second, product(first, &transposed(turn)))),
                    (None, Some(second)) => Some((pair.first, product(second, turn))),
                    _ => None,
                },
            );
        let Some((photo, turn)) = next else { break };
        turns[photo] = Some(turn);
    }
    let turns = turns
        .into_iter()
        .enumerate()
        .map(|(i, turn)| turn.ok_or(i))
        .collect::<Result<Vec<_>, _>>()?;
    let mut cameras = Cameras {
        turns,
        focals,
        pairs: links.into_iter().map(|(_, pair)| pair).collect(),
    };
    refine(&mut cameras);
    Ok(cameras)
}

/// Turns all cameras and changes the focal length until all matches fit best.
fn refine(cameras: &mut Cameras) {
    let count = cameras.turns.len();
    // Three angles for each camera and one common factor for the focal lengths.
    let size = 3 * count + 1;
    let mut damping = 1e-3;
    let mut cost = total_error(cameras);
    for _ in 0..30 {
        let (mut normal, mut right) = (vec![vec![0.0; size]; size], vec![0.0; size]);
        for pair in &cameras.pairs {
            let (i, j) = (pair.first, pair.second);
            let to_second = transposed(&cameras.turns[j]);
            for &(a, b) in &pair.points {
                let at = |factor: f64| {
                    let world = apply(&cameras.turns[i], ray(a, cameras.focals[i] * factor));
                    let [x, y, z] = apply(&to_second, world);
                    let focal = cameras.focals[j] * factor;
                    (
                        world,
                        [x, y, z],
                        [x / z * focal - b[0], y / z * focal - b[1]],
                    )
                };
                let (world, [x, y, z], off) = at(1.0);
                if z <= 0.05 {
                    continue;
                }
                let weight = robust(off[0].hypot(off[1])).1;
                let focal = cameras.focals[j];
                let mut slopes = [[0.0; 7]; 2];
                for axis in 0..3 {
                    let step = apply(&to_second, cross(IDENTITY[axis], world));
                    let slope = [
                        focal * (step[0] - x / z * step[2]) / z,
                        focal * (step[1] - y / z * step[2]) / z,
                    ];
                    for side in 0..2 {
                        slopes[side][axis] = slope[side];
                        slopes[side][3 + axis] = -slope[side];
                    }
                }
                let (more, less) = (at(1.0 + 1e-4).2, at(1.0 - 1e-4).2);
                for side in 0..2 {
                    slopes[side][6] = (more[side] - less[side]) / 2e-4;
                }
                let place = |k: usize| match k {
                    0..=2 => 3 * i + k,
                    3..=5 => 3 * j + k - 3,
                    _ => size - 1,
                };
                for (slope, off) in slopes.iter().zip(off) {
                    for k in 0..7 {
                        right[place(k)] -= weight * slope[k] * off;
                        for l in 0..7 {
                            normal[place(k)][place(l)] += weight * slope[k] * slope[l];
                        }
                    }
                }
            }
        }
        // The whole scene may turn, and a factor far from 1 is not likely.
        for (k, row) in normal.iter_mut().enumerate() {
            row[k] = row[k] * (1.0 + damping) + 1.0;
        }
        let Some(step) = solved(normal, right) else {
            break;
        };
        let changed = Cameras {
            turns: (0..count)
                .map(|i| {
                    let axis = [step[3 * i], step[3 * i + 1], step[3 * i + 2]];
                    product(&rotation(axis), &cameras.turns[i])
                })
                .collect(),
            focals: cameras
                .focals
                .iter()
                .map(|focal| focal * (1.0 + step[size - 1]).clamp(0.8, 1.25))
                .collect(),
            pairs: std::mem::take(&mut cameras.pairs),
        };
        let better = total_error(&changed);
        if better < cost {
            let done = cost - better < 1e-6 * cost;
            *cameras = changed;
            cost = better;
            damping *= 0.3;
            if done {
                break;
            }
        } else {
            cameras.pairs = changed.pairs;
            damping *= 10.0;
            if damping > 1e6 {
                break;
            }
        }
    }
}

/// Cost and weight of an error. Large errors count less than their square.
fn robust(error: f64) -> (f64, f64) {
    const USUAL: f64 = 1.0;
    if error <= USUAL {
        (error * error, 1.0)
    } else {
        (2.0 * USUAL * error - USUAL * USUAL, USUAL / error)
    }
}

fn total_error(cameras: &Cameras) -> f64 {
    let of_pair = |pair: &Pair| -> f64 {
        let turn = product(
            &transposed(&cameras.turns[pair.second]),
            &cameras.turns[pair.first],
        );
        let (from, to) = (cameras.focals[pair.first], cameras.focals[pair.second]);
        pair.points
            .iter()
            .map(|&(a, b)| robust(error(&turn, ray(a, from), b, to).min(1e6)).0)
            .sum()
    };
    cameras.pairs.iter().map(of_pair).sum()
}

/// Gauss elimination.
pub fn solved(mut rows: Vec<Vec<f64>>, mut right: Vec<f64>) -> Option<Vec<f64>> {
    let size = right.len();
    for column in 0..size {
        let pivot = (column..size)
            .max_by(|&a, &b| rows[a][column].abs().total_cmp(&rows[b][column].abs()))?;
        if rows[pivot][column].abs() < 1e-12 {
            return None;
        }
        rows.swap(column, pivot);
        right.swap(column, pivot);
        let (done, below) = rows.split_at_mut(column + 1);
        let row = &done[column];
        for (offset, other) in below.iter_mut().enumerate() {
            let factor = other[column] / row[column];
            for k in column..size {
                other[k] -= factor * row[k];
            }
            right[column + 1 + offset] -= factor * right[column];
        }
    }
    for column in (0..size).rev() {
        let known: f64 = (column + 1..size).map(|k| rows[column][k] * right[k]).sum();
        right[column] = (right[column] - known) / rows[column][column];
    }
    Some(right)
}
