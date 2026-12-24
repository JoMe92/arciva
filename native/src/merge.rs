//! Merges photos: different exposures of one scene, or parts of a panorama.

use crate::align::{self, Cameras, Features, Matrix, Vector};
use crate::blend::{Blender, Layer};
use crate::photo;
use image::{imageops, RgbImage};
use rayon::prelude::*;
use std::path::PathBuf;

/// Corners are looked for in photos of this size, which is enough for parts of a pixel.
const SMALL_EDGE: u32 = 2000;
/// About 1.2 GB of memory while photos are merged.
const MAX_PIXELS: f64 = 50_000_000.0;
/// The diagonal of a 35 mm film, in mm.
const FILM_DIAGONAL: f64 = 43.27;
const HDR_LEVELS: usize = 9;
const PANORAMA_LEVELS: usize = 6;
const NOBODY: u8 = u8::MAX;

pub struct Input {
    pub path: PathBuf,
    /// Quarters of a full turn, clockwise.
    pub quarters: u8,
    /// As on 35 mm film, if the file says so.
    pub focal: Option<f64>,
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Shape {
    /// Straight lines stay straight. Only for small angles.
    Flat,
    /// Vertical lines stay straight.
    Cylinder,
    Sphere,
}

pub enum Kind {
    Hdr,
    /// The shape that suits the angle if there is none.
    Panorama(Option<Shape>),
}

#[derive(Debug, PartialEq)]
pub enum Problem {
    /// This photo has too little in common with the others.
    Unrelated(usize),
    Other(String),
}

impl From<String> for Problem {
    fn from(message: String) -> Self {
        Self::Other(message)
    }
}

pub struct Merged {
    pub image: RgbImage,
    pub icc: Option<Vec<u8>>,
}

/// A photo without its pixels in full size.
struct Known {
    size: (u32, u32),
    small: RgbImage,
    features: Features,
}

fn load(input: &Input) -> Result<(RgbImage, Option<Vec<u8>>), String> {
    let bytes = std::fs::read(&input.path).map_err(|e| e.to_string())?;
    let photo = photo::open(&bytes, input.quarters)?;
    let icc = photo.icc().map(<[u8]>::to_vec);
    Ok((photo::flatten(photo.image), icc))
}

/// `most_pixels` limits the size, for a first look at the result.
pub fn merge(inputs: &[Input], kind: Kind, most_pixels: Option<f64>) -> Result<Merged, Problem> {
    let most = most_pixels.unwrap_or(MAX_PIXELS).min(MAX_PIXELS);
    let mut icc = None;
    let mut photos = Vec::with_capacity(inputs.len());
    for (i, input) in inputs.iter().enumerate() {
        let (image, profile) = load(input)?;
        if i == 0 {
            icc = profile;
        } else if icc != profile {
            return Err("The photos have different color profiles."
                .to_string()
                .into());
        }
        let (width, height) = photo::fit(image.width(), image.height(), SMALL_EDGE);
        let small = photo::resize(&image, width, height)?;
        photos.push(Known {
            size: image.dimensions(),
            features: align::features(&small),
            small,
        });
    }
    let image = match kind {
        Kind::Hdr => hdr(inputs, &photos, most)?,
        Kind::Panorama(shape) => panorama(inputs, &photos, shape, most)?,
    };
    Ok(Merged { image, icc })
}

fn diagonal(image: &RgbImage) -> f64 {
    (image.width() as f64).hypot(image.height() as f64)
}

fn find_cameras(inputs: &[Input], photos: &[Known], guess: bool) -> Result<Cameras, usize> {
    let known: Option<Vec<f64>> = inputs
        .iter()
        .zip(photos)
        .map(|(input, photo)| Some(input.focal? * diagonal(&photo.small) / FILM_DIAGONAL))
        .collect();
    let is_known = known.is_some() || guess;
    // One focal length for all of them, about that of a normal lens.
    let focals =
        known.unwrap_or_else(|| photos.iter().map(|photo| diagonal(&photo.small)).collect());
    let features: Vec<&Features> = photos.iter().map(|photo| &photo.features).collect();
    align::solve(&features, focals, is_known, SMALL_EDGE as f64)
}

/// The surface of the finished picture, seen from the camera.
struct Canvas {
    shape: Shape,
    focal: f64,
    /// Where the middle of the view is.
    middle: (f64, f64),
    /// From the picture to the world.
    view: Matrix,
}

impl Canvas {
    fn ray(&self, x: f64, y: f64) -> Vector {
        let (x, y) = (
            (x + 0.5 - self.middle.0) / self.focal,
            (y + 0.5 - self.middle.1) / self.focal,
        );
        match self.shape {
            Shape::Flat => [x, y, 1.0],
            Shape::Cylinder => [x.sin(), y, x.cos()],
            Shape::Sphere => [x.sin() * y.cos(), y.sin(), x.cos() * y.cos()],
        }
    }
}

/// Where a direction is on a picture with this shape, in focal lengths.
fn place(shape: Shape, [x, y, z]: Vector) -> Option<(f64, f64)> {
    let level = x.hypot(z);
    match shape {
        Shape::Flat => (z > 0.05).then(|| (x / z, y / z)),
        Shape::Cylinder => (level > 0.05).then(|| (x.atan2(z), y / level)),
        Shape::Sphere => Some((x.atan2(z), y.atan2(level))),
    }
}

/// Finds the pixels of a photo that belong on the picture.
struct Lens {
    /// From the picture to the view of the camera.
    turn: Matrix,
    focal: f64,
    size: (f64, f64),
}

impl Lens {
    fn new(canvas: &Canvas, turn: &Matrix, focal: f64, (width, height): (u32, u32)) -> Self {
        Self {
            turn: align::product(&align::transposed(turn), &canvas.view),
            focal,
            size: (width as f64, height as f64),
        }
    }

    /// The pixel, also if it is outside of the photo.
    fn pixel(&self, ray: Vector) -> Option<(f64, f64)> {
        let [x, y, z] = align::apply(&self.turn, ray);
        (z > 0.02).then(|| {
            (
                x / z * self.focal + self.size.0 / 2.0 - 0.5,
                y / z * self.focal + self.size.1 / 2.0 - 0.5,
            )
        })
    }

    /// How far a pixel is from the edge, as a part of the photo. Negative if outside.
    fn inside(&self, (x, y): (f64, f64)) -> f64 {
        let across = x.min(self.size.0 - 1.0 - x) / self.size.0;
        let down = y.min(self.size.1 - 1.0 - y) / self.size.1;
        across.min(down)
    }
}

/// The color between pixels, by a cubic curve that keeps details. Outside of the photo
/// its edge goes on.
fn sample(image: &RgbImage, (x, y): (f64, f64)) -> [u8; 3] {
    let (width, height) = (image.width() as i64, image.height() as i64);
    let (left, top) = (x.floor(), y.floor());
    let parts = |t: f32| {
        [
            t * (-0.5 + t * (1.0 - 0.5 * t)),
            1.0 + t * t * (-2.5 + 1.5 * t),
            t * (0.5 + t * (2.0 - 1.5 * t)),
            t * t * (-0.5 + 0.5 * t),
        ]
    };
    let (across, down) = (parts((x - left) as f32), parts((y - top) as f32));
    let (left, top) = (left as i64, top as i64);
    let pixels = image.as_raw();
    let columns: [usize; 4] =
        std::array::from_fn(|k| (left + k as i64 - 1).clamp(0, width - 1) as usize * 3);
    let mut sum = [0.0f32; 3];
    for (k, down) in down.into_iter().enumerate() {
        let row = ((top + k as i64 - 1).clamp(0, height - 1) * width) as usize * 3;
        for (column, across) in columns.iter().zip(across) {
            for (sum, value) in sum.iter_mut().zip(&pixels[row + column..row + column + 3]) {
                *sum += down * across * *value as f32;
            }
        }
    }
    sum.map(|value| value.round().clamp(0.0, 255.0) as u8)
}

/// A photo as it looks on a part of the picture.
fn warp(
    image: &RgbImage,
    canvas: &Canvas,
    lens: &Lens,
    (left, top): (usize, usize),
    (width, height): (usize, usize),
) -> RgbImage {
    let mut pixels = vec![0u8; 3 * width * height];
    pixels
        .par_chunks_exact_mut(3 * width)
        .enumerate()
        .for_each(|(y, row)| {
            for (x, pixel) in row.as_chunks_mut::<3>().0.iter_mut().enumerate() {
                let ray = canvas.ray((left + x) as f64, (top + y) as f64);
                if let Some(at) = lens.pixel(ray) {
                    pixel.copy_from_slice(&sample(image, at));
                }
            }
        });
    RgbImage::from_raw(width as u32, height as u32, pixels).expect("size of the pixels")
}

fn luma(pixel: &[u8]) -> f32 {
    0.3 * pixel[0] as f32 + 0.59 * pixel[1] as f32 + 0.11 * pixel[2] as f32
}

fn mean_light(image: &RgbImage) -> f32 {
    let some = image.as_raw().as_chunks::<3>().0.iter().step_by(16);
    let count = some.len().max(1);
    some.map(|pixel| luma(pixel)).sum::<f32>() / count as f32
}

// Exposures

fn hdr(inputs: &[Input], photos: &[Known], most_pixels: f64) -> Result<RgbImage, Problem> {
    let mut order: Vec<usize> = (0..photos.len()).collect();
    order.sort_by(|&a, &b| mean_light(&photos[a].small).total_cmp(&mean_light(&photos[b].small)));
    // The middle exposure has the most in common with the others.
    let main = order[photos.len() / 2];
    let turns = match find_cameras(inputs, photos, true) {
        Ok(cameras) => Some(cameras),
        // Too dark, too bright or too smooth for corners, which is no problem if the
        // camera stood still.
        Err(unrelated) => {
            let still = photos.iter().all(|photo| {
                photo.size == photos[main].size
                    && align::likeness(&photo.small, &photos[main].small) > 0.5
            });
            if !still {
                return Err(Problem::Unrelated(unrelated));
            }
            None
        }
    };

    let (width, height) = photos[main].size;
    let scale = (most_pixels / (width as f64 * height as f64))
        .sqrt()
        .min(1.0);
    let size = (
        ((width as f64 * scale) as usize).max(1),
        ((height as f64 * scale) as usize).max(1),
    );
    let focal = |i: usize| {
        let small = &photos[i].small;
        let focal = turns.as_ref().map_or(diagonal(small), |c| c.focals[i]);
        focal * photos[i].size.0 as f64 / small.width() as f64
    };
    let turn = |i: usize| turns.as_ref().map_or(align::IDENTITY, |c| c.turns[i]);
    let canvas = Canvas {
        shape: Shape::Flat,
        focal: focal(main) * scale,
        middle: (size.0 as f64 / 2.0, size.1 as f64 / 2.0),
        view: turn(main),
    };
    let lenses: Vec<Lens> = (0..photos.len())
        .map(|i| Lens::new(&canvas, &turn(i), focal(i), photos[i].size))
        .collect();
    let on_canvas = |i: usize| -> Result<RgbImage, String> {
        let (image, _) = load(&inputs[i])?;
        let still = photos[i].size == (size.0 as u32, size.1 as u32)
            && [(0, 0), (size.0, 0), (0, size.1), size]
                .iter()
                .all(|&(x, y)| {
                    let (x, y) = (x as f64, y as f64);
                    lenses[i]
                        .pixel(canvas.ray(x, y))
                        .is_some_and(|(u, v)| (u - x).hypot(v - y) < 0.25)
                });
        // Between the pixels, a photo is never as sharp.
        Ok(if still {
            image
        } else {
            warp(&image, &canvas, &lenses[i], (0, 0), size)
        })
    };

    let reference = Cells::new(&on_canvas(main)?);
    let weights = |i: usize, image: &RgbImage| -> Vec<f32> {
        let still = (i != main).then(|| reference.agreement(&Cells::new(image)));
        exposure_weights(image, still.as_deref())
    };
    // Twice through all photos, as they do not fit into memory together.
    let mut total = vec![0.0f32; size.0 * size.1];
    for i in 0..photos.len() {
        let image = on_canvas(i)?;
        total
            .par_iter_mut()
            .zip(weights(i, &image))
            .for_each(|(total, weight)| *total += weight);
    }
    let mut blender = Blender::new(size.0, size.1, Blender::levels(size.0, size.1, HDR_LEVELS));
    for i in 0..photos.len() {
        let image = on_canvas(i)?;
        let mut weights = weights(i, &image);
        weights
            .par_iter_mut()
            .zip(&total)
            .for_each(|(weight, total)| *weight /= total);
        blender.add(Layer {
            left: 0,
            top: 0,
            image,
            weights,
        });
    }
    let everywhere = |x: usize, y: usize| {
        lenses.iter().all(|lens| {
            lens.pixel(canvas.ray(x as f64, y as f64))
                // The edge of a photo that did not move is a part of it.
                .is_some_and(|at| lens.inside(at) > -0.5 / size.0.max(size.1) as f64)
        })
    };
    Ok(cropped(blender.finish(), &everywhere))
}

/// Pixels count more the better they are exposed, the more color and detail they have.
fn exposure_weights(image: &RgbImage, still: Option<&[f32]>) -> Vec<f32> {
    let width = image.width() as usize;
    let height = image.height() as usize;
    let pixels = image.as_raw();
    let exposed: Vec<f32> = (0..256)
        .map(|value| (-(value as f32 / 255.0 - 0.5).powi(2) / (2.0 * 0.2 * 0.2)).exp())
        .collect();
    let light = |x: usize, y: usize| luma(&pixels[3 * (y * width + x)..]);
    let mut weights = vec![0.0; width * height];
    weights
        .par_chunks_mut(width)
        .enumerate()
        .for_each(|(y, row)| {
            for (x, weight) in row.iter_mut().enumerate() {
                let pixel = &pixels[3 * (y * width + x)..][..3];
                let good: f32 = pixel.iter().map(|&value| exposed[value as usize]).product();
                let most = *pixel.iter().max().unwrap_or(&0) as f32;
                let least = *pixel.iter().min().unwrap_or(&0) as f32;
                let around = light(x.saturating_sub(1), y)
                    + light((x + 1).min(width - 1), y)
                    + light(x, y.saturating_sub(1))
                    + light(x, (y + 1).min(height - 1));
                let detail = (around - 4.0 * light(x, y)).abs() / 255.0;
                let still = still.map_or(1.0, |still| {
                    still[y / CELL * width.div_ceil(CELL) + x / CELL]
                });
                *weight = good
                    * (0.3 + (most - least) / 255.0)
                    * (0.2 + detail.min(1.0))
                    * still
                    // Something has to be there also where all photos are black.
                    + 1e-7;
            }
        });
    weights
}

const CELL: usize = 4;

/// The brightness of a photo in squares of a few pixels, to find what has moved.
struct Cells {
    light: Vec<u8>,
    width: usize,
}

impl Cells {
    fn new(image: &RgbImage) -> Self {
        let (width, height) = (image.width() as usize, image.height() as usize);
        let columns = width.div_ceil(CELL);
        let mut light = vec![0; columns * height.div_ceil(CELL)];
        light
            .par_chunks_mut(columns)
            .enumerate()
            .for_each(|(row, to)| {
                for (column, to) in to.iter_mut().enumerate() {
                    let (mut sum, mut count) = (0.0, 0.0);
                    for y in row * CELL..((row + 1) * CELL).min(height) {
                        for x in column * CELL..((column + 1) * CELL).min(width) {
                            sum += luma(&image.as_raw()[3 * (y * width + x)..]);
                            count += 1.0;
                        }
                    }
                    *to = (sum / count) as u8;
                }
            });
        Self {
            light,
            width: columns,
        }
    }

    fn darker(&self) -> [f64; 257] {
        let mut counts = [0.0; 257];
        for &light in &self.light {
            counts[light as usize + 1] += 1.0 / self.light.len() as f64;
        }
        for i in 1..257 {
            counts[i] += counts[i - 1];
        }
        counts
    }

    /// Near 1 where the other photo shows the same in another exposure, near 0 where
    /// something has moved.
    fn agreement(&self, other: &Cells) -> Vec<f32> {
        let (here, there) = (self.darker(), other.darker());
        // The same share of a photo is darker than a thing, whatever the exposure is.
        let expected: Vec<(f32, f32)> = (0..256)
            .map(|light| {
                let (from, to) = (there[light] + 0.002, there[light + 1] - 0.002);
                let least = (0..256).find(|&i| here[i + 1] >= from).unwrap_or(255);
                let most = (0..256).rev().find(|&i| here[i] <= to).unwrap_or(0);
                (least.min(most) as f32, least.max(most) as f32)
            })
            .collect();
        let off: Vec<f32> = self
            .light
            .iter()
            .zip(&other.light)
            .map(|(&here, &there)| {
                // Without details here, there is nothing to compare with.
                if !(10..=245).contains(&here) {
                    return 0.0;
                }
                let (least, most) = expected[there as usize];
                let here = here as f32;
                (least - here).max(here - most).max(0.0)
            })
            .collect();
        let height = off.len() / self.width;
        align::blurred(&off, self.width, height, 2)
            .into_iter()
            .map(|off| (-(off / 16.0).powi(2)).exp())
            .collect()
    }
}

// Panoramas

fn panorama(
    inputs: &[Input],
    photos: &[Known],
    shape: Option<Shape>,
    most_pixels: f64,
) -> Result<RgbImage, Problem> {
    let cameras = find_cameras(inputs, photos, false).map_err(Problem::Unrelated)?;
    let gains = gains(photos, &cameras);
    let view = level_view(&cameras.turns);
    let to_view = align::transposed(&view);

    // The angles that all photos cover together.
    let edges = |shape: Shape, i: usize| -> Vec<(f64, f64)> {
        let small = &photos[i].small;
        let (width, height) = (small.width() as f64, small.height() as f64);
        const STEPS: usize = 24;
        (0..=STEPS)
            .flat_map(|row| (0..=STEPS).map(move |column| (column, row)))
            .filter_map(|(column, row)| {
                let x = (column as f64 / STEPS as f64 - 0.5) * width;
                let y = (row as f64 / STEPS as f64 - 0.5) * height;
                let ray = align::unit([x, y, cameras.focals[i]]);
                let world = align::apply(&cameras.turns[i], ray);
                place(shape, align::apply(&to_view, world))
            })
            .collect()
    };
    let bounds = |shape: Shape, photos: &mut dyn Iterator<Item = usize>| {
        photos.flat_map(|i| edges(shape, i)).fold(
            [f64::MAX, f64::MAX, f64::MIN, f64::MIN],
            |[left, top, right, bottom], (x, y)| {
                [left.min(x), top.min(y), right.max(x), bottom.max(y)]
            },
        )
    };
    let shape = shape.unwrap_or_else(|| {
        let [left, top, right, bottom] = bounds(Shape::Sphere, &mut (0..photos.len()));
        if right - left < 75f64.to_radians() && bottom - top < 75f64.to_radians() {
            Shape::Flat
        } else if top.abs().max(bottom.abs()) < 50f64.to_radians() {
            Shape::Cylinder
        } else {
            Shape::Sphere
        }
    });
    let [left, top, right, bottom] = bounds(shape, &mut (0..photos.len()));
    // Straight lines need endless space near a right angle.
    let limit = |value: f64| value.clamp(-6.0, 6.0);
    let (left, top, right, bottom) = (limit(left), limit(top), limit(right), limit(bottom));

    let full = |i: usize| photos[i].size.0 as f64 / photos[i].small.width() as f64;
    let focal = (0..photos.len())
        .map(|i| cameras.focals[i] * full(i))
        .fold(0.0, f64::max);
    let area = (right - left) * (bottom - top) * focal * focal;
    let focal = focal
        * (most_pixels / area).sqrt().min(1.0)
        // More than JPEG files can have.
        * (60_000.0 / (focal * (right - left).max(bottom - top))).min(1.0);
    let size = (
        (((right - left) * focal) as usize).max(1),
        (((bottom - top) * focal) as usize).max(1),
    );
    let canvas = Canvas {
        shape,
        focal,
        middle: (-left * focal, -top * focal),
        view,
    };
    let lenses: Vec<Lens> = (0..photos.len())
        .map(|i| {
            Lens::new(
                &canvas,
                &cameras.turns[i],
                cameras.focals[i] * full(i),
                photos[i].size,
            )
        })
        .collect();

    // Each place takes the photo in whose middle it is most.
    let mut owners = vec![NOBODY; size.0 * size.1];
    owners
        .par_chunks_mut(size.0)
        .enumerate()
        .for_each(|(y, row)| {
            for (x, owner) in row.iter_mut().enumerate() {
                let ray = canvas.ray(x as f64, y as f64);
                let mut most = 0.0;
                for (i, lens) in lenses.iter().enumerate() {
                    if let Some(at) = lens.pixel(ray) {
                        let inside = lens.inside(at);
                        if inside > most {
                            (most, *owner) = (inside, i as u8);
                        }
                    }
                }
            }
        });

    let levels = Blender::levels(size.0, size.1, PANORAMA_LEVELS);
    let mut blender = Blender::new(size.0, size.1, levels);
    for (i, input) in inputs.iter().enumerate() {
        let [x0, y0, x1, y1] = bounds(shape, &mut std::iter::once(i));
        // The edge goes on for as long as the largest level looks.
        let more = 4 << levels;
        let step = (1 << levels) as f64;
        let start =
            |value: f64| ((value - more as f64).max(0.0) / step).floor() as usize * (1 << levels);
        let end = |value: f64, end: usize| {
            let value = ((value + more as f64) / step).ceil() * step;
            (value.max(1.0) as usize).min(end)
        };
        let (from_left, from_top) = (start((x0 - left) * focal), start((y0 - top) * focal));
        let part = (
            end((x1 - left) * focal, size.0) - from_left,
            end((y1 - top) * focal, size.1) - from_top,
        );
        let (mut image, _) = load(input)?;
        let mut lens = Lens::new(
            &canvas,
            &cameras.turns[i],
            cameras.focals[i] * full(i),
            photos[i].size,
        );
        // Leaving out pixels would make edges rough.
        let scale = focal / lens.focal;
        if scale < 0.75 {
            let (width, height) = photos[i].size;
            let width = ((width as f64 * scale) as u32).max(1);
            let height = ((height as f64 * scale) as u32).max(1);
            image = photo::resize(&image, width, height)?;
            lens = Lens::new(&canvas, &cameras.turns[i], focal, (width, height));
        }
        let mut image = warp(&image, &canvas, &lens, (from_left, from_top), part);
        let curve: Vec<[u8; 3]> = (0..256)
            .map(|value| gains[i].map(|gain| (value as f64 * gain).round().min(255.0) as u8))
            .collect();
        image.par_chunks_exact_mut(3).for_each(|pixel| {
            for (channel, value) in pixel.iter_mut().enumerate() {
                *value = curve[*value as usize][channel];
            }
        });
        let weights = (0..part.0 * part.1)
            .into_par_iter()
            .map(|at| {
                let (x, y) = (at % part.0 + from_left, at / part.0 + from_top);
                (owners[y * size.0 + x] == i as u8) as u8 as f32
            })
            .collect();
        blender.add(Layer {
            left: from_left,
            top: from_top,
            image,
            weights,
        });
    }
    let covered = |x: usize, y: usize| owners[y * size.0 + x] != NOBODY;
    Ok(cropped(blender.finish(), &covered))
}

/// A view into the middle of the photos in which the horizon is level.
fn level_view(turns: &[Matrix]) -> Matrix {
    let column =
        |turn: &Matrix, axis: usize| -> Vector { std::array::from_fn(|row| turn[row][axis]) };
    let sum = |axis: usize| {
        turns.iter().fold([0.0; 3], |sum, turn| {
            let next = column(turn, axis);
            std::array::from_fn(|i| sum[i] + next[i])
        })
    };
    // People keep the camera level, so its sides all point to the horizon. What stands
    // on all of them points down.
    let mut sides = [[0.0; 3]; 3];
    for turn in turns {
        let side = column(turn, 0);
        for i in 0..3 {
            for j in 0..3 {
                sides[i][j] += side[i] * side[j] / turns.len() as f64;
            }
        }
    }
    let middle = align::unit(sum(1));
    let mut down = middle;
    for _ in 0..200 {
        // Turns towards the direction in which the sides have the least part.
        let part = align::apply(&sides, down);
        down = align::unit(std::array::from_fn(|i| down[i] - 0.5 * part[i]));
    }
    // Photos above each other all have the same side, which leaves too much open.
    let part = align::dot(down, align::apply(&sides, down));
    let spread = 1.0 - align::dot(align::unit(sum(0)), sum(0)) / turns.len() as f64;
    if spread < 0.003 || part > 0.05 || align::dot(down, middle) < 0.8 {
        down = middle;
    }
    let forward = sum(2);
    let level = align::dot(forward, down);
    let mut forward: Vector = std::array::from_fn(|i| forward[i] - level * down[i]);
    if align::dot(forward, forward) < 1e-3 {
        // All around: any direction is the middle.
        let side = column(&turns[0], 0);
        forward = align::cross(side, down);
    }
    let forward = align::unit(forward);
    let right = align::cross(down, forward);
    align::transposed(&[right, down, forward])
}

/// Factors for the colors of each photo, so that those next to each other look the same.
fn gains(photos: &[Known], cameras: &Cameras) -> Vec<[f64; 3]> {
    let count = photos.len();
    let color = |i: usize, [x, y]: [f64; 2]| -> [f64; 3] {
        let image = &photos[i].small;
        let at = |value: f64, end: u32| (value + end as f64 / 2.0) as i64;
        let (x, y) = (at(x, image.width()), at(y, image.height()));
        let mut sum = [0.0; 3];
        for v in y - 3..=y + 3 {
            for u in x - 3..=x + 3 {
                let u = u.clamp(0, image.width() as i64 - 1) as u32;
                let v = v.clamp(0, image.height() as i64 - 1) as u32;
                for (sum, value) in sum.iter_mut().zip(image.get_pixel(u, v).0) {
                    *sum += value as f64 / 49.0;
                }
            }
        }
        sum
    };
    let mut result = vec![[1.0; 3]; count];
    let mut systems = vec![(vec![vec![0.0; count]; count], vec![0.0; count]); 3];
    for pair in &cameras.pairs {
        let (i, j) = (pair.first, pair.second);
        let part = 1.0 / pair.points.len() as f64;
        for &(a, b) in &pair.points {
            let (a, b) = (color(i, a), color(j, b));
            for channel in 0..3 {
                let (a, b) = (a[channel], b[channel]);
                // Where a photo is white or black, nobody knows how bright it was.
                if a.max(b) > 245.0 || a.min(b) < 5.0 {
                    continue;
                }
                // Ratios, as otherwise it would be best if all photos became darker.
                let ratio = part * (b / a).ln();
                let (normal, right) = &mut systems[channel];
                normal[i][i] += part;
                normal[j][j] += part;
                normal[i][j] -= part;
                normal[j][i] -= part;
                right[i] += ratio;
                right[j] -= ratio;
            }
        }
    }
    for (channel, (mut normal, right)) in systems.into_iter().enumerate() {
        for (i, row) in normal.iter_mut().enumerate() {
            // Each photo wants to stay as it is, but only a little.
            row[i] += 0.01;
        }
        if let Some(found) = align::solved(normal, right) {
            for (gains, found) in result.iter_mut().zip(found) {
                gains[channel] = found.exp().clamp(0.5, 2.0);
            }
        }
    }
    result
}

/// The largest part of the picture without empty corners.
fn cropped(image: RgbImage, covered: &(dyn Fn(usize, usize) -> bool + Sync)) -> RgbImage {
    let (width, height) = (image.width() as usize, image.height() as usize);
    // Small enough to be fast, fine enough to lose little.
    let step = (width.max(height) / 1000).max(1);
    let (columns, rows) = (width / step, height / step);
    let full: Vec<Vec<bool>> = (0..rows)
        .into_par_iter()
        .map(|row| {
            (0..columns)
                .map(|column| {
                    let mut pixels = (row * step..(row + 1) * step)
                        .flat_map(|y| (column * step..(column + 1) * step).map(move |x| (x, y)));
                    pixels.all(|(x, y)| covered(x, y))
                })
                .collect()
        })
        .collect();
    let (mut best, mut area) = ((0, 0, columns, rows), 0);
    let mut depths = vec![0usize; columns];
    for (row, full) in full.iter().enumerate() {
        for (depth, full) in depths.iter_mut().zip(full) {
            *depth = if *full { *depth + 1 } else { 0 };
        }
        // Rectangles that end in this row, by their lowest column.
        let mut open: Vec<(usize, usize)> = Vec::new();
        for column in 0..=columns {
            let depth = depths.get(column).copied().unwrap_or(0);
            let mut start = column;
            while let Some(&(from, high)) = open.last() {
                if high < depth {
                    break;
                }
                if high * (column - from) > area {
                    area = high * (column - from);
                    best = (from, row + 1 - high, column - from, high);
                }
                start = from;
                open.pop();
            }
            open.push((start, depth));
        }
    }
    let (left, top, wide, high) = best;
    // What did not fit into whole steps at the end belongs to the last one.
    let wide = if left + wide == columns {
        width - left * step
    } else {
        wide * step
    };
    let high = if top + high == rows {
        height - top * step
    } else {
        high * step
    };
    if (wide, high) == (width, height) {
        return image;
    }
    let (left, top) = ((left * step) as u32, (top * step) as u32);
    imageops::crop_imm(&image, left, top, wide as u32, high as u32).to_image()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgb;

    /// A scene all around the camera: patches of light with soft edges.
    fn scene(direction: Vector) -> [f64; 3] {
        let [x, y, z] = align::unit(direction);
        std::array::from_fn(|channel| {
            let mut sum = 0.0;
            for (size, part) in [(5.0, 0.5), (17.0, 0.3), (43.0, 0.2)] {
                let at = [
                    x * size + 7.0,
                    y * size + 3.0,
                    z * size + channel as f64 * 0.3,
                ];
                let cell = at.map(f64::floor);
                let mut value = 0.0;
                for corner in 0..8u32 {
                    let mut weight = 1.0;
                    let mut hash = 17i64;
                    for axis in 0..3 {
                        let up = (corner >> axis & 1) as f64;
                        let t = at[axis] - cell[axis];
                        let t = t * t * (3.0 - 2.0 * t);
                        weight *= if up == 1.0 { t } else { 1.0 - t };
                        hash = (hash * 31 + (cell[axis] + up) as i64).wrapping_mul(0x5bd1_e995)
                            & 0xffff_ffff;
                        hash ^= hash >> 13;
                    }
                    value += weight * (hash % 1000) as f64 / 1000.0;
                }
                sum += part * value;
            }
            sum.clamp(0.0, 1.0)
        })
    }

    fn turned(right: f64, up: f64, roll: f64) -> Matrix {
        let (sin, cos) = right.sin_cos();
        let around = [[cos, 0.0, sin], [0.0, 1.0, 0.0], [-sin, 0.0, cos]];
        let (sin, cos) = up.sin_cos();
        let above = [[1.0, 0.0, 0.0], [0.0, cos, -sin], [0.0, sin, cos]];
        let (sin, cos) = roll.sin_cos();
        let tilted = [[cos, -sin, 0.0], [sin, cos, 0.0], [0.0, 0.0, 1.0]];
        align::product(&around, &align::product(&above, &tilted))
    }

    const SIZE: (u32, u32) = (600, 400);
    const FOCAL: f64 = 600.0;

    fn shot(turn: &Matrix, light: impl Fn(f64) -> f64 + Sync) -> RgbImage {
        RgbImage::from_fn(SIZE.0, SIZE.1, |x, y| {
            let ray = [
                x as f64 + 0.5 - SIZE.0 as f64 / 2.0,
                y as f64 + 0.5 - SIZE.1 as f64 / 2.0,
                FOCAL,
            ];
            Rgb(scene(align::apply(turn, ray))
                .map(|value| (light(value) * 255.0).round().clamp(0.0, 255.0) as u8))
        })
    }

    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let name = format!("arciva-merge-{name}-{}", std::process::id());
            let path = std::env::temp_dir().join(name);
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }

        fn inputs(&self, photos: &[RgbImage], focal: Option<f64>) -> Vec<Input> {
            let save = |(i, photo): (usize, &RgbImage)| {
                let path = self.0.join(format!("{i}.png"));
                photo.save(&path).unwrap();
                Input {
                    path,
                    quarters: 0,
                    focal,
                }
            };
            photos.iter().enumerate().map(save).collect()
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn mean_difference(a: &RgbImage, b: &RgbImage) -> f64 {
        let some = a.as_raw().iter().zip(b.as_raw()).step_by(31);
        let count = some.len() as f64;
        some.map(|(a, b)| a.abs_diff(*b) as f64).sum::<f64>() / count
    }

    fn film_focal() -> f64 {
        FOCAL / (SIZE.0 as f64).hypot(SIZE.1 as f64) * FILM_DIAGONAL
    }

    #[test]
    fn the_turns_of_the_camera_are_found() {
        let turns = [
            turned(0.0, 0.0, 0.0),
            turned(0.45, 0.03, 0.02),
            turned(0.9, -0.02, -0.03),
        ];
        let photos: Vec<RgbImage> = turns.iter().map(|turn| shot(turn, |v| v)).collect();
        let found: Vec<Features> = photos.iter().map(align::features).collect();
        let found: Vec<&Features> = found.iter().collect();
        for (focal, known) in [(FOCAL, true), (FOCAL * 1.07, true), (100.0, false)] {
            let cameras = align::solve(&found, vec![focal; 3], known, 600.0).unwrap();
            assert!(
                (cameras.focals[0] / FOCAL - 1.0).abs() < 0.01,
                "{} instead of {FOCAL}",
                cameras.focals[0]
            );
            for i in 1..3 {
                let between =
                    |turns: &[Matrix]| align::product(&align::transposed(&turns[0]), &turns[i]);
                let (is, was) = (between(&cameras.turns), between(&turns));
                for (is, was) in is.iter().flatten().zip(was.iter().flatten()) {
                    assert!((is - was).abs() < 0.004, "{is} instead of {was}");
                }
            }
        }
    }

    #[test]
    fn a_panorama_shows_the_scene_once_and_level() {
        // The second photo is darker, and the camera is not quite level.
        let turns = [
            turned(-0.45, 0.02, 0.01),
            turned(0.0, 0.0, -0.015),
            turned(0.45, 0.01, 0.0),
        ];
        let lights = [1.0, 0.85, 1.0];
        let photos: Vec<RgbImage> = turns
            .iter()
            .zip(lights)
            .map(|(turn, light)| shot(turn, |v| 0.1 + 0.75 * v * light))
            .collect();
        let folder = Folder::new("panorama");
        for (shape, focal) in [
            (Some(Shape::Cylinder), Some(film_focal())),
            (Some(Shape::Sphere), None),
            (None, Some(film_focal())),
        ] {
            let inputs = folder.inputs(&photos, focal);
            let result = merge(&inputs, Kind::Panorama(shape), None).unwrap().image;
            let (width, height) = result.dimensions();
            assert!((950..1200).contains(&width), "{width}");
            assert!((320..=400).contains(&height), "{height}");

            // The middle photo is in the middle of the result. How the brightness was
            // shared between the photos does not matter here.
            let focal = FOCAL;
            let most = (-20..=20)
                .flat_map(|dy| (-40..=40).map(move |dx| (dx, dy)))
                .map(|(dx, dy)| {
                    let (mut sum, mut count) = (0.0, 0);
                    for y in (100..300).step_by(23) {
                        for x in (150..450).step_by(23) {
                            let (u, v) = (x as f64 - 300.0, y as f64 - 200.0);
                            let across = (u / focal).atan();
                            let down = v / u.hypot(focal);
                            let down = match shape {
                                Some(Shape::Sphere) => down.atan(),
                                _ => down,
                            };
                            let to_x = width as f64 / 2.0 + across * focal + dx as f64;
                            let to_y = height as f64 / 2.0 + down * focal + dy as f64;
                            let is = result.get_pixel(to_x as u32, to_y as u32);
                            let was = photos[1].get_pixel(x, y);
                            sum += (0..3).map(|c| is[c].abs_diff(was[c]) as f64).sum::<f64>();
                            count += 3;
                        }
                    }
                    sum / count as f64
                })
                .fold(f64::MAX, f64::min);
            assert!(most < 16.0, "{shape:?}: {most}");
        }
    }

    #[test]
    fn photos_of_something_else_are_named() {
        let photos = [
            shot(&turned(0.0, 0.0, 0.0), |v| v),
            shot(&turned(0.4, 0.0, 0.0), |v| v),
            shot(&turned(3.0, 0.0, 0.0), |v| v),
        ];
        let folder = Folder::new("unrelated");
        let inputs = folder.inputs(&photos, Some(film_focal()));
        for kind in [Kind::Panorama(None), Kind::Hdr] {
            let problem = merge(&inputs, kind, None).err();
            assert_eq!(problem, Some(Problem::Unrelated(2)));
        }
    }

    /// Two parts of the scene, one of them too bright for the same exposure.
    fn contrast(value: f64, bright: bool) -> f64 {
        (0.05 + 0.95 * value) * if bright { 4.0 } else { 0.35 }
    }

    fn exposed(turn: &Matrix, exposure: f64) -> RgbImage {
        let mut bright = shot(turn, |v| (contrast(v, true) * exposure).powf(0.45).min(1.0));
        let dark = shot(turn, |v| {
            (contrast(v, false) * exposure).powf(0.45).min(1.0)
        });
        for (x, y, pixel) in dark.enumerate_pixels() {
            if x < SIZE.0 / 2 {
                bright.put_pixel(x, y, *pixel);
            }
        }
        bright
    }

    fn detail(image: &RgbImage, columns: std::ops::Range<u32>) -> f64 {
        let (mut sum, mut count) = (0.0, 0.0);
        for y in 20..image.height() - 20 {
            for x in columns.clone() {
                let light = |x: u32| luma(&image.get_pixel(x, y).0) as f64;
                sum += (light(x) - light(x + 4)).abs();
                count += 1.0;
            }
        }
        sum / count
    }

    #[test]
    fn exposures_together_show_dark_and_bright_parts() {
        let still = turned(0.0, 0.0, 0.0);
        let photos: Vec<RgbImage> = [0.2, 1.0, 5.0]
            .iter()
            .map(|exposure| exposed(&still, *exposure))
            .collect();
        let folder = Folder::new("hdr");
        let inputs = folder.inputs(&photos, None);
        let result = merge(&inputs, Kind::Hdr, None).unwrap().image;
        assert_eq!(result.dimensions(), SIZE);
        // Each single photo lacks details on one of the sides.
        let sides = [40..240, 360..560];
        let best = |side: &std::ops::Range<u32>| {
            photos
                .iter()
                .map(|photo| detail(photo, side.clone()))
                .fold(0.0, f64::max)
        };
        for side in &sides {
            let (is, was) = (detail(&result, side.clone()), best(side));
            assert!(is > 0.55 * was, "{is} of {was}");
        }
    }

    #[test]
    fn exposures_from_the_hand_lie_on_each_other() {
        let light = |exposure: f64| move |v: f64| ((0.1 + 0.9 * v) * exposure).powf(0.45).min(1.0);
        let shaken = [
            turned(0.006, -0.004, 0.004),
            turned(0.0, 0.0, 0.0),
            turned(-0.005, 0.007, -0.003),
        ];
        let still = turned(0.0, 0.0, 0.0);
        let take = |turns: [&Matrix; 3]| -> Vec<RgbImage> {
            turns
                .iter()
                .zip([0.35, 0.7, 1.4])
                .map(|(turn, exposure)| shot(turn, light(exposure)))
                .collect()
        };
        let folder = Folder::new("hand");
        let result = |photos: Vec<RgbImage>| {
            let inputs = folder.inputs(&photos, Some(film_focal()));
            merge(&inputs, Kind::Hdr, None).unwrap().image
        };
        let from_hand = result(take([&shaken[0], &shaken[1], &shaken[2]]));
        let wanted = result(take([&still, &still, &still]));
        // Only the middle is in all photos.
        let (width, height) = from_hand.dimensions();
        assert!(width > 585 && height > 385, "{width} x {height}");
        let part =
            |image: &RgbImage, x: u32, y: u32| imageops::crop_imm(image, x, y, 500, 300).to_image();
        let middle = part(&wanted, 50, 50);
        let least = (30..=50)
            .flat_map(|y| (30..=50).map(move |x| (x, y)))
            .map(|(x, y)| mean_difference(&part(&from_hand, x, y), &middle))
            .fold(f64::MAX, f64::min);
        assert!(least < 2.5, "{least}");
    }

    #[test]
    fn what_moved_is_there_once() {
        let still = turned(0.0, 0.0, 0.0);
        let mut photos: Vec<RgbImage> = [0.35, 0.7, 1.4]
            .iter()
            .map(|exposure| shot(&still, |v| ((0.2 + 0.8 * v) * exposure).powf(0.45).min(1.0)))
            .collect();
        let empty = {
            let folder = Folder::new("empty");
            merge(&folder.inputs(&photos, None), Kind::Hdr, None)
                .unwrap()
                .image
        };
        // Somebody in black walks through the darkest photo.
        for y in 150..300 {
            for x in 400..460 {
                photos[0].put_pixel(x, y, Rgb([4, 4, 4]));
            }
        }
        let folder = Folder::new("moved");
        let result = merge(&folder.inputs(&photos, None), Kind::Hdr, None)
            .unwrap()
            .image;
        let part = |image: &RgbImage| imageops::crop_imm(image, 410, 160, 40, 130).to_image();
        let off = mean_difference(&part(&result), &part(&empty));
        assert!(off < 9.0, "{off}");
    }

    #[test]
    fn only_full_corners_stay() {
        let image = RgbImage::new(100, 50);
        assert_eq!(cropped(image.clone(), &|_, _| true).dimensions(), (100, 50));
        let part = cropped(image, &|x, y| x >= 10 && (x < 70 || y >= 25));
        assert_eq!(part.dimensions(), (60, 50));
    }
}
