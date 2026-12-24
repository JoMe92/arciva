//! Develops scans of film: turns negatives into positives and gives scans their tones.
//!
//! This happens before all other edits, on all bits the scan has, because a negative only
//! uses a small part of the range. The browser does the same for the preview, see
//! `frontend/src/features/workspace/film/develop.ts`. `tests/film.json` holds examples
//! that both have to agree on.

use crate::auto::{Crop, Rect};
use crate::photo;
use image::{DynamicImage, ImageBuffer, Pixel, RgbImage};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// A color negative.
    Color,
    /// A black and white negative.
    Bw,
    /// A slide, or a scan that already is a positive.
    Slide,
}

/// The paper that the film is printed on. The values come with the edits, so that
/// photos stay as they are when the list of profiles changes.
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct Paper {
    contrast: f64,
    saturation: f64,
    /// Exponents for the tones of red, green and blue.
    curve: [f64; 3],
    /// Color of black and of white.
    low: [f64; 3],
    high: [f64; 3],
}

impl Default for Paper {
    fn default() -> Self {
        Self {
            contrast: 0.0,
            saturation: 1.0,
            curve: [1.0; 3],
            low: [0.0; 3],
            high: [1.0; 3],
        }
    }
}

/// `black` and `white` are the values of the scan, from 0 to 1, that become black and
/// white. In a negative, black is the bright film base.
#[derive(Debug, Clone, Deserialize)]
pub struct Film {
    pub kind: Kind,
    black: [f64; 3],
    white: [f64; 3],
    #[serde(default)]
    brightness: f64,
    #[serde(default)]
    contrast: f64,
    #[serde(default)]
    blacks: f64,
    #[serde(default)]
    whites: f64,
    #[serde(default)]
    temperature: f64,
    #[serde(default)]
    tint: f64,
    #[serde(default = "one")]
    saturation: f64,
    #[serde(default)]
    paper: Paper,
}

fn one() -> f64 {
    1.0
}

/// The part of the edits that belongs to this module.
#[derive(Deserialize)]
struct Edits {
    film: Option<Film>,
}

/// The film settings in the edits of a photo.
pub fn of_edits(adjustments: Option<&str>) -> Result<Option<Film>, String> {
    let Some(adjustments) = adjustments else {
        return Ok(None);
    };
    let edits: Edits =
        serde_json::from_str(adjustments).map_err(|e| format!("invalid adjustments: {e}"))?;
    Ok(edits.film)
}

/// Shares of red, green and blue in the brightness.
const WEIGHTS: [f32; 3] = [0.2126, 0.7152, 0.0722];
/// Below, there is only noise, and the logarithm has no end.
const DARKEST: f64 = 1.0 / 512.0;
/// How far the sliders for black and white move the ends.
const END_RANGE: f64 = 0.2;
/// Steps of the table for the paper.
const PAPER_STEPS: usize = 4095;

/// Where a value of the scan lies between black (0) and white (1).
///
/// The density of film grows with the logarithm of the light, and a scan holds its
/// inverse. The gamma of the scan is a factor of the logarithm, so it cancels out.
fn position(kind: Kind, value: f64, black: f64, white: f64) -> f64 {
    if kind == Kind::Slide {
        return (value - black) / (white - black).max(0.02);
    }
    let black = black.max(2.0 * DARKEST);
    let range = (black / white.max(DARKEST)).ln().max(0.05);
    (black / value.max(DARKEST)).ln() / range
}

impl Film {
    /// The colors of the result are ours. Only a positive keeps those of the scan.
    pub fn keeps_profile(&self) -> bool {
        self.kind == Kind::Slide
    }

    /// Exponents that brighten the photo and shift the colors of its middle tones.
    fn exponents(&self) -> [f64; 3] {
        let all = 4f64.powf(-self.brightness);
        if self.kind == Kind::Bw {
            return [all; 3];
        }
        [
            all * 2f64.powf(-0.5 * self.temperature),
            all * 2f64.powf(0.5 * self.tint),
            all * 2f64.powf(0.5 * self.temperature),
        ]
    }

    /// The tones of one color for all values of the scan.
    fn tones(&self, channel: usize, most: usize) -> Vec<f32> {
        let exponent = self.exponents()[channel];
        let contrast = (self.contrast + self.paper.contrast).clamp(-1.0, 1.0);
        let contrast = if contrast < 0.0 {
            contrast / 2.0
        } else {
            contrast
        };
        let start = -END_RANGE * self.blacks;
        let end = 1.0 - END_RANGE * self.whites;
        (0..=most)
            .map(|value| {
                let value = value as f64 / most as f64;
                let place = position(self.kind, value, self.black[channel], self.white[channel]);
                let tone = ((place - start) / (end - start))
                    .clamp(0.0, 1.0)
                    .powf(exponent);
                let curved = tone * tone * (3.0 - 2.0 * tone);
                (tone + contrast * (curved - tone)) as f32
            })
            .collect()
    }

    /// What the paper makes of the tones of one color, from 0 to 255.
    fn print(&self, channel: usize) -> Vec<u8> {
        let paper = &self.paper;
        let (low, high) = (paper.low[channel], paper.high[channel]);
        (0..=PAPER_STEPS)
            .map(|step| {
                let tone = (step as f64 / PAPER_STEPS as f64).powf(paper.curve[channel]);
                ((low + (high - low) * tone) * 255.0)
                    .round()
                    .clamp(0.0, 255.0) as u8
            })
            .collect()
    }

    fn saturation(&self) -> f32 {
        if self.kind == Kind::Bw {
            0.0
        } else {
            (self.saturation * self.paper.saturation).max(0.0) as f32
        }
    }

    /// The positive with 8 bits per color, which is what the renderer takes.
    pub fn develop(&self, image: DynamicImage) -> DynamicImage {
        let alpha = image.color().has_alpha();
        let deep = !matches!(
            image,
            DynamicImage::ImageRgb8(_)
                | DynamicImage::ImageRgba8(_)
                | DynamicImage::ImageLuma8(_)
                | DynamicImage::ImageLumaA8(_)
        );
        match (deep, alpha) {
            (false, false) => DynamicImage::ImageRgb8(self.apply(image.into_rgb8(), 255)),
            (false, true) => DynamicImage::ImageRgba8(self.apply(image.into_rgba8(), 255)),
            (true, false) => DynamicImage::ImageRgb8(self.apply(image.into_rgb16(), 65535)),
            (true, true) => DynamicImage::ImageRgba8(self.apply(image.into_rgba16(), 65535)),
        }
    }

    fn apply<P, Q>(
        &self,
        image: ImageBuffer<P, Vec<P::Subpixel>>,
        most: usize,
    ) -> ImageBuffer<Q, Vec<u8>>
    where
        P: Pixel,
        P::Subpixel: Into<u32> + Sync,
        Q: Pixel<Subpixel = u8>,
    {
        let tones = [0, 1, 2].map(|channel| self.tones(channel, most));
        let print = [0, 1, 2].map(|channel| self.print(channel));
        let saturation = self.saturation();
        let (width, height) = image.dimensions();
        let parts = P::CHANNEL_COUNT as usize;
        let mut result = vec![0u8; width as usize * height as usize * parts];
        result
            .par_chunks_mut(width as usize * parts)
            .zip(image.as_raw().par_chunks(width as usize * parts))
            .for_each(|(to, from)| {
                for (to, from) in to.chunks_exact_mut(parts).zip(from.chunks_exact(parts)) {
                    let tone = [0, 1, 2].map(|c| tones[c][from[c].into() as usize]);
                    let gray: f32 = tone.iter().zip(WEIGHTS).map(|(t, w)| t * w).sum();
                    for c in 0..3 {
                        let value = (gray + (tone[c] - gray) * saturation).clamp(0.0, 1.0);
                        to[c] = print[c][(value * PAPER_STEPS as f32 + 0.5) as usize];
                    }
                    if parts == 4 {
                        to[3] = (from[3].into() * 255 / most as u32) as u8;
                    }
                }
            });
        ImageBuffer::from_raw(width, height, result).expect("the size stays the same")
    }
}

/// Values to start from for one scan.
#[derive(Debug, Serialize)]
pub struct Analysis {
    pub kind: Kind,
    pub black: [f64; 3],
    pub white: [f64; 3],
    pub brightness: f64,
    pub temperature: f64,
    pub tint: f64,
    /// The picture without the holder, the light around it and the edge of the film.
    pub crop: Option<Crop>,
}

const LONG_EDGE: u32 = 640;
/// The light behind the film, and holes in it.
const LIGHT: f64 = 0.94;
/// A film holder or the mount of a slide.
const DARK: f64 = 0.09;
const MAX_ANGLE: f64 = 6.0;
const ANGLE_STEP: f64 = 0.1;

/// Finds the picture in a scan, what is on it and the values that develop it.
pub fn analyze(bytes: &[u8], kind: Option<Kind>) -> Result<Analysis, String> {
    let image = photo::flatten(photo::open(bytes, 0)?.image);
    let (width, height) = photo::fit(image.width(), image.height(), LONG_EDGE);
    let image = if (width, height) == image.dimensions() {
        image
    } else {
        photo::resize(&image, width, height)?
    };
    let kind = kind.unwrap_or_else(|| guess_kind(&image));
    let bright = match kind {
        Kind::Slide => None,
        _ => brightest(&image),
    };
    let frame = find_frame(&image, bright);
    let inside = pixels_inside(&image, frame.as_ref());
    // Without a border, the brightest place may be anything.
    let base = bright.filter(|_| frame.is_some());
    let (black, white) = ends(&inside, kind, base);
    let (brightness, temperature, tint) = balance(&inside, kind, black, white, base.is_some());
    Ok(Analysis {
        kind,
        black: black.map(|value| rounded(value, 4)),
        white: white.map(|value| rounded(value, 4)),
        brightness,
        temperature,
        tint,
        crop: frame,
    })
}

fn rounded(value: f64, digits: i32) -> f64 {
    let factor = 10f64.powi(digits);
    // Without a negative zero.
    (value * factor).round() / factor + 0.0
}

fn color(pixel: &image::Rgb<u8>) -> [f64; 3] {
    pixel.0.map(|value| value as f64 / 255.0)
}

fn is_light([r, g, b]: [f64; 3]) -> bool {
    r.min(g).min(b) > LIGHT
}

fn is_dark([r, g, b]: [f64; 3]) -> bool {
    r.max(g).max(b) < DARK
}

fn percentile(values: &mut [f64], share: f64) -> f64 {
    if values.is_empty() {
        return 0.0;
    }
    let index = ((values.len() - 1) as f64 * share).round() as usize;
    *values.select_nth_unstable_by(index, f64::total_cmp).1
}

/// Pixels that show film, neither the holder nor the light.
fn film_pixels(image: &RgbImage) -> Vec<[f64; 3]> {
    image
        .pixels()
        .map(color)
        .filter(|&pixel| !is_light(pixel) && !is_dark(pixel))
        .collect()
}

fn guess_kind(image: &RgbImage) -> Kind {
    let pixels = film_pixels(image);
    if pixels.len() < 100 {
        return Kind::Slide;
    }
    let ratio = |a: usize, b: usize| -> Vec<f64> {
        let of = |pixel: &[f64; 3]| (pixel[a].max(DARKEST) / pixel[b].max(DARKEST)).ln();
        pixels.iter().map(of).collect()
    };
    let (mut warm, mut green) = (ratio(0, 2), ratio(1, 2));
    let spread = |values: &mut Vec<f64>| percentile(values, 0.9) - percentile(values, 0.1);
    // The same tint everywhere, such as that of the base, is no color.
    if spread(&mut warm) < 0.12 && spread(&mut green) < 0.12 {
        return Kind::Bw;
    }
    // The mask of a color negative is orange, and so is nearly everything on it.
    let Some(base) = brightest(image) else {
        return Kind::Slide;
    };
    let orange = base[0] > base[1] && base[1] > base[2] && base[2] < 0.78 * base[0];
    if orange && percentile(&mut warm, 0.12) > 0.05 {
        Kind::Color
    } else {
        Kind::Slide
    }
}

/// The color of the brightest pixels, which show the film base if it is there.
fn brightest(image: &RgbImage) -> Option<[f64; 3]> {
    let (width, height) = image.dimensions();
    // Around a hole, light mixes with the base, and the result is brighter than it.
    let near_light = |x: u32, y: u32| {
        (y.saturating_sub(2)..(y + 3).min(height)).any(|y| {
            (x.saturating_sub(2)..(x + 3).min(width))
                .any(|x| is_light(color(image.get_pixel(x, y))))
        })
    };
    let pixels: Vec<_> = image
        .enumerate_pixels()
        .map(|(x, y, pixel)| (x, y, color(pixel)))
        .filter(|&(x, y, pixel)| !is_light(pixel) && !is_dark(pixel) && !near_light(x, y))
        .map(|(_, _, pixel)| pixel)
        .collect();
    if pixels.is_empty() {
        return None;
    }
    let sum = |pixel: &[f64; 3]| pixel.iter().sum::<f64>();
    let mut sums: Vec<f64> = pixels.iter().map(sum).collect();
    let limit = percentile(&mut sums, 0.99);
    // The noise of the base goes both ways, so its middle lies a little lower.
    let bright: Vec<_> = pixels
        .iter()
        .filter(|pixel| sum(pixel) >= 0.92 * limit)
        .collect();
    Some([0, 1, 2].map(|c| {
        let mut values: Vec<f64> = bright.iter().map(|pixel| pixel[c]).collect();
        percentile(&mut values, 0.5)
    }))
}

/// Where the picture begins when looking from the four edges of the scan, and the frame
/// that most of these places agree on.
fn find_frame(image: &RgbImage, base: Option<[f64; 3]>) -> Option<Crop> {
    let (width, height) = (image.width() as usize, image.height() as usize);
    if width.min(height) < 60 {
        return None;
    }
    let outside: Vec<bool> = image
        .pixels()
        .map(|pixel| {
            let pixel = color(pixel);
            let is_base = |base: [f64; 3]| {
                (0..3).all(|c| (pixel[c].max(DARKEST) / base[c].max(DARKEST)).ln().abs() < 0.1)
            };
            is_light(pixel) || is_dark(pixel) || base.is_some_and(is_base)
        })
        .collect();

    // From each edge inwards to the first place behind which nearly all is picture.
    // Letters on the edge of the film are too small for that.
    let middle = [width as f64 / 2.0, height as f64 / 2.0];
    let depth = |length: usize| (length / 40).max(6);
    let begin = |length: usize, at: &dyn Fn(usize) -> bool| {
        let window = depth(length);
        let limit = length * 2 / 5;
        let mut found = (0..window).filter(|&i| at(i)).count();
        for start in 0..limit {
            if !at(start) && found * 5 <= window {
                return Some(start);
            }
            found += at(start + window) as usize;
            found -= at(start) as usize;
        }
        None
    };
    // Places relative to the center, for left, right, top and bottom.
    let mut places: [Vec<[f64; 2]>; 4] = Default::default();
    for y in 0..height {
        let row = &outside[y * width..(y + 1) * width];
        let line = y as f64 + 0.5 - middle[1];
        if let Some(x) = begin(width, &|x| row[x]) {
            places[0].push([x as f64 - middle[0], line]);
        }
        if let Some(x) = begin(width, &|x| row[width - 1 - x]) {
            places[1].push([(width - x) as f64 - middle[0], line]);
        }
    }
    for x in 0..width {
        let line = x as f64 + 0.5 - middle[0];
        if let Some(y) = begin(height, &|y| outside[y * width + x]) {
            places[2].push([line, y as f64 - middle[1]]);
        }
        if let Some(y) = begin(height, &|y| outside[(height - 1 - y) * width + x]) {
            places[3].push([line, (height - y) as f64 - middle[1]]);
        }
    }

    // At the right angle, the places along a side of the picture fall on one spot.
    let reach = middle[0].hypot(middle[1]).ceil() + 2.0;
    let edge = [-middle[0], middle[0], -middle[1], middle[1]];
    let vote = |side: usize, angle: f64, all: bool| {
        let (sin, cos) = angle.to_radians().sin_cos();
        let mut votes = vec![0u32; 2 * reach as usize + 3];
        for [x, y] in &places[side] {
            let along = if side < 2 { x } else { y };
            // A picture that reaches the edge of the scan says nothing about the angle.
            if !all && (along - edge[side]).abs() < 1.5 {
                continue;
            }
            let spot = if side < 2 {
                x * cos + y * sin
            } else {
                y * cos - x * sin
            };
            votes[(spot + reach + 0.5) as usize] += 1;
        }
        // Between two pixels, half of the places fall on each.
        let best = (1..votes.len() - 1)
            .max_by_key(|&i| votes[i - 1] + 2 * votes[i] + votes[i + 1])
            .unwrap_or(1);
        let count = votes[best - 1] + votes[best] + votes[best + 1];
        (best as f64 - reach, count as f64, votes)
    };
    let steps = (MAX_ANGLE / ANGLE_STEP).round() as i32;
    let score = |angle: f64| -> f64 {
        let of = |side| {
            let (_, _, votes) = vote(side, angle, false);
            let smooth = votes.windows(2).map(|pair| (pair[0] + pair[1]) as f64);
            smooth.map(|sum| sum * sum).sum::<f64>()
        };
        (0..4).map(of).sum()
    };
    let level = score(0.0);
    let best = (-steps..=steps)
        .map(|step| step as f64 * ANGLE_STEP)
        .map(|angle| (angle, score(angle)))
        .max_by(|a, b| a.1.total_cmp(&b.1))?;
    let angle = if best.1 > 1.1 * level && best.0.abs() < MAX_ANGLE - 0.05 {
        rounded(best.0, 1)
    } else {
        0.0
    };

    let mut found = false;
    let mut sides = edge;
    for (side, place) in sides.iter_mut().enumerate() {
        let (mut spot, count, _) = vote(side, angle, true);
        let length = if side < 2 { height } else { width };
        if count < 0.3 * length as f64 {
            // Shadows at the edge look like the film base, so the picture seems to begin
            // later in some lines. Those where it begins first are right.
            match earliest(&places[side], side, angle) {
                Some(place) if 2 * places[side].len() > length => spot = place,
                _ => continue,
            }
        }
        let border = (spot - edge[side]).abs();
        if border < 1.5 {
            continue;
        }
        found = true;
        // A little less, against a line of what is outside.
        let inset = 1.0 + 0.003 * width.max(height) as f64;
        *place = spot
            + if side.is_multiple_of(2) {
                inset
            } else {
                -inset
            };
    }
    if !found {
        return None;
    }
    without_corners(&mut sides, angle, middle);
    let [left, right, top, bottom] = sides;
    let rect = Rect {
        x: rounded(((left + middle[0]) / width as f64).max(0.0), 4),
        y: rounded(((top + middle[1]) / height as f64).max(0.0), 4),
        width: rounded((right - left) / width as f64, 4),
        height: rounded((bottom - top) / height as f64, 4),
    };
    (rect.width >= 0.3 && rect.height >= 0.3).then_some(Crop {
        rotation: angle,
        rect,
    })
}

/// Where a side of the picture is according to the lines in which it begins early.
fn earliest(places: &[[f64; 2]], side: usize, angle: f64) -> Option<f64> {
    let (sin, cos) = angle.to_radians().sin_cos();
    let mut spots: Vec<f64> = places
        .iter()
        .map(|[x, y]| match side {
            0 | 1 => x * cos + y * sin,
            _ => y * cos - x * sin,
        })
        .collect();
    let share = if side.is_multiple_of(2) { 0.15 } else { 0.85 };
    (!spots.is_empty()).then(|| percentile(&mut spots, share))
}

/// Moves the sides inwards until no corner lies beyond the scan.
fn without_corners(sides: &mut [f64; 4], angle: f64, middle: [f64; 2]) {
    let (sin, cos) = angle.to_radians().sin_cos();
    for _ in 0..50 {
        let mut fits = true;
        for corner in 0..4 {
            let (across, down) = (corner % 2, 2 + corner / 2);
            let (x, y) = (sides[across], sides[down]);
            let beyond_x = (x * cos - y * sin).abs() - middle[0];
            let beyond_y = (x * sin + y * cos).abs() - middle[1];
            if beyond_x > 1e-3 {
                sides[across] -= beyond_x * x.signum();
                fits = false;
            }
            if beyond_y > 1e-3 {
                sides[down] -= beyond_y * y.signum();
                fits = false;
            }
        }
        if fits {
            return;
        }
    }
}

/// The pixels of the frame, a little away from its edge.
fn pixels_inside(image: &RgbImage, crop: Option<&Crop>) -> Vec<[f64; 3]> {
    let (width, height) = (image.width() as f64, image.height() as f64);
    let (angle, [left, top, right, bottom]) = match crop {
        Some(Crop { rotation, rect }) => (
            *rotation,
            [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height],
        ),
        None => (0.0, [0.0, 0.0, 1.0, 1.0]),
    };
    let margin = 0.02;
    let (sin, cos) = angle.to_radians().sin_cos();
    let inside: Vec<_> = image
        .enumerate_pixels()
        .filter(|(x, y, _)| {
            let (x, y) = (
                *x as f64 + 0.5 - width / 2.0,
                *y as f64 + 0.5 - height / 2.0,
            );
            let across = (x * cos + y * sin) / width + 0.5;
            let down = (y * cos - x * sin) / height + 0.5;
            (left + margin..right - margin).contains(&across)
                && (top + margin..bottom - margin).contains(&down)
        })
        .map(|(_, _, pixel)| color(pixel))
        .collect();
    if inside.is_empty() {
        image.pixels().map(color).collect()
    } else {
        inside
    }
}

/// The values of the scan that become black and white.
fn ends(pixels: &[[f64; 3]], kind: Kind, base: Option<[f64; 3]>) -> ([f64; 3], [f64; 3]) {
    let level = |c: usize, share: f64| {
        let mut values: Vec<f64> = pixels.iter().map(|pixel| pixel[c]).collect();
        percentile(&mut values, share)
    };
    let low = [0, 1, 2].map(|c| level(c, 0.002));
    let mut high = [0, 1, 2].map(|c| level(c, 0.998));
    if kind == Kind::Slide {
        // The colors of a positive are right already, so all channels change alike, and
        // a dark photo stays dark.
        let black = low.into_iter().fold(1.0, f64::min).min(0.12);
        let white = high.into_iter().fold(0.0, f64::max).max(0.7);
        return ([black; 3], [white; 3]);
    }
    // The base is what black looks like. The darkest value of each channel is not: in a
    // meadow, blue has none that is dark, and the shadows would become blue.
    if let Some(base) = base {
        let density = |value: f64, c: usize| (base[c].max(DARKEST) / value.max(DARKEST)).ln();
        let full = [0, 1, 2].map(|c| density(low[c], c));
        if full.into_iter().all(|range| range > 0.05) {
            let first = (0..3).map(|c| density(high[c], c) / full[c]);
            let first = first.fold(1.0, f64::min).max(0.0);
            high = [0, 1, 2].map(|c| base[c] * (-first * full[c]).exp());
        }
    }
    // A plain wall must not get the full range of tones.
    let range = [0, 1, 2]
        .map(|c| (high[c].max(DARKEST) / low[c].max(DARKEST)).ln())
        .into_iter()
        .fold(0.0, f64::max);
    let missing = (0.35 - range).max(0.0) / 2.0;
    (
        high.map(|value| (value * missing.exp()).clamp(2.0 * DARKEST, 1.0)),
        low.map(|value| (value / missing.exp()).max(DARKEST)),
    )
}

/// Brightness, temperature and tint that bring the middle tones to a neutral gray.
fn balance(
    pixels: &[[f64; 3]],
    kind: Kind,
    black: [f64; 3],
    white: [f64; 3],
    base_known: bool,
) -> (f64, f64, f64) {
    if kind == Kind::Slide {
        return (0.0, 0.0, 0.0);
    }
    let middle = [0, 1, 2].map(|c| {
        let place = |pixel: &[f64; 3]| position(kind, pixel[c], black[c], white[c]);
        let mut values: Vec<f64> = pixels.iter().map(place).collect();
        percentile(&mut values, 0.5).clamp(0.02, 0.98)
    });
    let gray: f64 = (0..3).map(|c| middle[c] * WEIGHTS[c] as f64).sum();
    // Only a part of the way, so that a photo taken at night stays dark and one taken in
    // the evening stays warm.
    let exponent = 0.45f64.ln() / gray.ln();
    let brightness = (-0.5 * exponent.log2() / 2.0).clamp(-0.4, 0.4);
    if kind == Kind::Bw {
        return (rounded(brightness, 2), 0.0, 0.0);
    }
    let [r, g, b] = middle.map(|value| gray.ln() / value.ln());
    // With a neutral black there is less to correct, and more that is just the scene.
    let (part, most) = if base_known {
        (0.25, 0.25)
    } else {
        (0.5, 0.45)
    };
    let temperature = (part * (b / r).log2()).clamp(-most, most);
    let tint = (part * 2.0 * (g / (r * b).sqrt()).log2()).clamp(-most, most);
    (
        rounded(brightness, 2),
        rounded(temperature, 2),
        rounded(tint, 2),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageFormat, Rgb, Rgba, RgbaImage};
    use std::io::Cursor;

    fn png(image: impl Into<DynamicImage>) -> Vec<u8> {
        let mut file = Cursor::new(Vec::new());
        image.into().write_to(&mut file, ImageFormat::Png).unwrap();
        file.into_inner()
    }

    /// A scene with all tones from `darkest` on and some color.
    fn scene(x: f64, y: f64, darkest: f64) -> [f64; 3] {
        let tone = darkest + (0.97 - darkest) * x;
        let wave = 0.12 * (y * 25.0).sin() * (1.0 - (2.0 * x - 1.0).powi(2));
        [tone + wave, tone, tone - wave].map(|value| value.clamp(0.02, 0.98))
    }

    const BASE: [f64; 3] = [0.86, 0.6, 0.42];

    /// What a scanner sees of the scene on a negative.
    fn negative([r, g, b]: [f64; 3], base: [f64; 3]) -> Rgb<u8> {
        let density = [r * 0.9, g * 1.05, b * 1.15];
        let value = |c: usize| base[c] * (-density[c]).exp();
        Rgb([0, 1, 2].map(|c| (value(c) * 255.0).round() as u8))
    }

    /// A strip in a dark holder: light through the holes, the base, and the picture that
    /// is turned clockwise by `angle`. The picture takes x from 0.14 to 0.88 and y from
    /// 0.2 to 0.8.
    fn strip(angle: f64, base: [f64; 3], darkest: f64) -> RgbImage {
        let (width, height) = (900.0, 640.0);
        let (sin, cos) = angle.to_radians().sin_cos();
        RgbImage::from_fn(width as u32, height as u32, |x, y| {
            let (x, y) = (x as f64 + 0.5 - width / 2.0, y as f64 + 0.5 - height / 2.0);
            let across = (x * cos + y * sin) / width + 0.5;
            let down = (y * cos - x * sin) / height + 0.5;
            if !(0.04..0.96).contains(&down) {
                return Rgb([6, 6, 7]);
            }
            let hole = (0.08..0.14).contains(&down) || (0.86..0.92).contains(&down);
            if hole && (across * 14.0).rem_euclid(1.0) < 0.5 {
                return Rgb([252, 253, 252]);
            }
            if (0.14..0.88).contains(&across) && (0.2..0.8).contains(&down) {
                let scene = scene((across - 0.14) / 0.74, (down - 0.2) / 0.6, darkest);
                return negative(scene, base);
            }
            Rgb(base.map(|value| (value * 255.0).round() as u8))
        })
    }

    fn film(json: &str) -> Film {
        serde_json::from_str(json).unwrap()
    }

    fn settings(found: &Analysis) -> String {
        format!(r#"{{"film":{}}}"#, serde_json::to_string(found).unwrap())
    }

    #[test]
    fn examples_shared_with_the_browser() {
        #[derive(Deserialize)]
        struct Example {
            name: String,
            film: Film,
            scan: Vec<[u8; 3]>,
            photo: Vec<[u8; 3]>,
        }
        let examples: Vec<Example> =
            serde_json::from_str(include_str!("../tests/film.json")).unwrap();
        assert!(!examples.is_empty());
        for example in examples {
            let scan = RgbImage::from_fn(example.scan.len() as u32, 1, |x, _| {
                Rgb(example.scan[x as usize])
            });
            let result = example.film.develop(scan.into()).into_rgb8();
            let result: Vec<_> = result.pixels().map(|pixel| pixel.0).collect();
            assert_eq!(result, example.photo, "{}", example.name);
        }
    }

    #[test]
    fn a_strip_becomes_the_picture() {
        for (angle, base) in [(0.0, BASE), (1.5, BASE), (-2.4, BASE), (0.8, [0.72; 3])] {
            let file = png(strip(angle, base, 0.12));
            let found = analyze(&file, None).unwrap();
            let gray = base == [0.72; 3];
            // The scene has color, so it is not mistaken for black and white.
            assert_eq!(
                found.kind,
                if gray { Kind::Slide } else { Kind::Color },
                "{angle}"
            );
            let found = if gray {
                analyze(&file, Some(Kind::Color)).unwrap()
            } else {
                found
            };
            let crop = found.crop.as_ref().unwrap();
            assert!((crop.rotation - angle).abs() <= 0.2, "{angle}: {crop:?}");
            for (is, wanted) in [
                (crop.rect.x, 0.14),
                (crop.rect.y, 0.2),
                (crop.rect.x + crop.rect.width, 0.88),
                (crop.rect.y + crop.rect.height, 0.8),
            ] {
                assert!((is - wanted).abs() < 0.015, "{angle}: {crop:?}");
            }

            let edits = settings(&found).replace(
                "\"film\"",
                &format!(r#""crop":{},"film""#, serde_json::to_string(crop).unwrap()),
            );
            let scan = photo::open(&file, 0).unwrap();
            let done = photo::render(scan, Some(&edits), None, None).unwrap();
            assert!(done.icc.is_none());
            let done = RgbImage::from_raw(done.width, done.height, done.pixels).unwrap();
            let at = |x: f64| {
                let x = (x * (done.width() - 1) as f64) as u32;
                let column = (0..done.height()).map(|y| color(done.get_pixel(x, y)));
                let sum = column.fold([0.0; 3], |a, b| [0, 1, 2].map(|c| a[c] + b[c]));
                sum.map(|value| value / done.height() as f64)
            };
            let (left, center, right) = (at(0.02), at(0.5), at(0.98));
            assert!(left[1] < 0.15 && right[1] > 0.85, "{left:?} {right:?}");
            assert!((0.35..0.6).contains(&center[1]), "{center:?}");
            assert!((center[0] - center[2]).abs() < 0.08, "{center:?}");
        }
    }

    #[test]
    fn shadows_at_the_edge_are_no_film_base() {
        let found = analyze(&png(strip(0.0, BASE, 0.03)), None).unwrap();
        let rect = found.crop.unwrap().rect;
        assert!((0.13..0.2).contains(&rect.x), "{rect:?}");
        assert!((rect.x + rect.width - 0.88).abs() < 0.015, "{rect:?}");
    }

    #[test]
    fn black_and_white_negatives() {
        let scan = strip(1.0, [0.8, 0.79, 0.77], 0.12);
        let gray = RgbImage::from_fn(scan.width(), scan.height(), |x, y| {
            let value = scan.get_pixel(x, y).0[1];
            Rgb([value, value, (value as f32 * 0.97) as u8])
        });
        let found = analyze(&png(gray), None).unwrap();
        assert_eq!(found.kind, Kind::Bw);
        assert!((found.crop.unwrap().rotation - 1.0).abs() <= 0.2);
        assert_eq!((found.temperature, found.tint), (0.0, 0.0));
    }

    #[test]
    fn slides_keep_their_colors_and_lose_the_mount() {
        let slide = RgbImage::from_fn(600, 600, |x, y| {
            let (x, y) = (x as f64 / 600.0, y as f64 / 600.0);
            if (0.1..0.9).contains(&x) && (0.2..0.8).contains(&y) {
                let [r, g, b] = scene((x - 0.1) / 0.8, (y - 0.2) / 0.6, 0.03);
                Rgb([r * 0.8 + 0.1, g * 0.8 + 0.1, b * 0.7 + 0.1].map(|v| (v * 255.0) as u8))
            } else {
                Rgb([4, 4, 4])
            }
        });
        let found = analyze(&png(slide), None).unwrap();
        assert_eq!(found.kind, Kind::Slide);
        assert_eq!(found.black[0], found.black[2]);
        let rect = found.crop.unwrap().rect;
        assert!((rect.x - 0.1).abs() < 0.012 && (rect.height - 0.6).abs() < 0.02);
    }

    #[test]
    fn a_scan_without_border_keeps_its_frame() {
        let scan = RgbImage::from_fn(600, 400, |x, y| {
            negative(scene(x as f64 / 600.0, y as f64 / 400.0, 0.03), BASE)
        });
        let found = analyze(&png(scan), None).unwrap();
        assert_eq!(found.kind, Kind::Color);
        if let Some(crop) = found.crop {
            // The darkest edge of the scene looks like the base.
            assert_eq!(crop.rotation, 0.0);
            assert!(
                crop.rect.width > 0.88 && crop.rect.height > 0.98,
                "{crop:?}"
            );
        }
        let plain = RgbImage::from_pixel(300, 200, Rgb([128; 3]));
        assert!(analyze(&png(plain), None).unwrap().crop.is_none());
        let tiny = RgbImage::from_pixel(1, 1, Rgb([5, 9, 200]));
        assert!(analyze(&png(tiny), None).unwrap().crop.is_none());
    }

    #[test]
    fn all_bits_of_the_scan_count() {
        // A thin negative: the tones differ by less than one step of 8 bits.
        let scan = image::ImageBuffer::from_fn(64, 1, |x, _| Rgb([30000u16 - 40 * x as u16; 3]));
        let film = film(r#"{"kind":"bw","black":[0.458,0.458,0.458],"white":[0.419,0.419,0.419]}"#);
        let photo = film.develop(DynamicImage::ImageRgb16(scan)).into_rgb8();
        let mut tones: Vec<u8> = photo.pixels().map(|pixel| pixel.0[0]).collect();
        assert!(tones.windows(2).all(|pair| pair[0] < pair[1]), "{tones:?}");
        tones.dedup();
        assert_eq!(tones.len(), 64);
    }

    #[test]
    fn transparency_stays() {
        let scan = RgbaImage::from_pixel(2, 2, Rgba([120, 90, 60, 77]));
        let film = film(r#"{"kind":"color","black":[0.9,0.6,0.4],"white":[0.2,0.1,0.1]}"#);
        let photo = film.develop(scan.into());
        assert!(photo.color().has_alpha());
        assert_eq!(photo.into_rgba8().get_pixel(0, 0).0[3], 77);
    }

    #[test]
    fn strange_values_do_no_harm() {
        let scan = RgbImage::from_fn(256, 1, |x, _| Rgb([x as u8; 3]));
        for kind in ["color", "bw", "slide"] {
            for (black, white) in [(0.0, 0.0), (0.0, 1.0), (1.0, 1.0), (0.5, 0.5)] {
                let film = film(&format!(
                    r#"{{"kind":"{kind}","black":[{black},{black},{black}],
                    "white":[{white},{white},{white}],"blacks":-1,"whites":1}}"#
                ));
                film.develop(scan.clone().into());
            }
        }
    }

    #[test]
    fn edits_without_film() {
        assert!(of_edits(None).unwrap().is_none());
        assert!(of_edits(Some("{}")).unwrap().is_none());
        assert!(of_edits(Some(r#"{"film":null}"#)).unwrap().is_none());
        assert!(of_edits(Some(r#"{"film":{"kind":"x"}}"#)).is_err());
    }
}
