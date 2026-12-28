//! Suggests adjustments for a photo from its brightness, its colors and its lines.
//!
//! The values undo what the renderer does in `operations.rs`, in the same order:
//! exposure, contrast, highlights and shadows, then the color balance.

use crate::film::Film;
use crate::photo;
use image::{imageops, GrayImage, RgbImage};
use serde::Serialize;

/// Enough for lines, and fast.
const LONG_EDGE: u32 = 768;

/// Without the parts there is nothing to go by for.
#[derive(Debug, Default, Serialize)]
pub struct Suggestion {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exposure: Option<Exposure>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<Color>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub crop: Option<Crop>,
    /// The upright lines run together, as the camera looked up or down. No angle helps there.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub converging: bool,
}

#[derive(Debug, Serialize)]
pub struct Exposure {
    pub exposure: f64,
    pub contrast: f64,
    pub highlights: f64,
    pub shadows: f64,
}

#[derive(Debug, Serialize)]
pub struct Color {
    pub temperature: f64,
    pub tint: f64,
}

#[derive(Debug, Serialize)]
pub struct Crop {
    pub rotation: f64,
    pub rect: Rect,
}

/// The largest part with the shape of the photo that has no empty corners.
#[derive(Debug, Serialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

pub fn suggest(bytes: &[u8], film: Option<&Film>) -> Result<Suggestion, String> {
    let image = photo::open(bytes, 0)?.image;
    let image = photo::flatten(match film {
        Some(film) => film.develop(image),
        None => image,
    });
    let (width, height) = photo::fit(image.width(), image.height(), LONG_EDGE);
    let image = if (width, height) == image.dimensions() {
        image
    } else {
        photo::resize(&image, width, height)?
    };
    let Straight { angle, converging } = straight(&image);
    Ok(Suggestion {
        exposure: exposure(&image),
        color: color(&image),
        crop: angle.map(|rotation| crop(rotation, width as f64, height as f64)),
        converging,
    })
}

fn rounded(value: f64, digits: i32) -> f64 {
    let factor = 10f64.powi(digits);
    // Without a negative zero.
    (value * factor).round() / factor + 0.0
}

/// Nobody sees smaller changes, so they do not count as a correction.
fn visible(value: f64) -> f64 {
    let value = rounded(value, 2);
    if value.abs() < 0.03 {
        0.0
    } else {
        value
    }
}

fn brightness([r, g, b]: [u8; 3]) -> f64 {
    (0.2126 * r as f64 + 0.7152 * g as f64 + 0.0722 * b as f64) / 255.0
}

fn exposure(image: &RgbImage) -> Option<Exposure> {
    let mut counts = [0u32; 256];
    for pixel in image.pixels() {
        counts[(brightness(pixel.0) * 255.0).round() as usize] += 1;
    }
    let total: u32 = counts.iter().sum();
    let level = |share: f64| {
        let mut left = share * total as f64;
        let index = counts.iter().position(|count| {
            left -= *count as f64;
            left <= 0.0
        });
        index.unwrap_or(255) as f64 / 255.0
    };
    let (black, dark, middle, white) = (level(0.005), level(0.1), level(0.5), level(0.995));
    if white - black < 0.02 {
        // One color only. There is nothing to go by.
        return None;
    }

    // Only photos that are clearly dark or bright change, and only a part of the way, so
    // that one taken at night stays dark. The brightest areas of a dark one may clip a little.
    let wanted = (middle.clamp(0.35, 0.65) / middle.max(0.02)).powf(0.55);
    // Without anything bright, there is room for more light.
    let room = (0.95 / white).powf(0.7).min(0.5 / middle.max(0.02));
    let wanted = if room > 1.0 { wanted.max(room) } else { wanted };
    let gain = wanted.min(1.2 * 0.98 / white).clamp(0.75, 2.2);
    let gain = if (gain - 1.0).abs() < 0.05 { 1.0 } else { gain };

    // Flat photos get the full range, others keep theirs.
    let range = (white * gain).min(1.0) - black * gain;
    let contrast = (0.9 / range.max(0.1)).powf(0.7).clamp(1.0, 1.25);
    let after = |value: f64| (value * gain - 0.5) * contrast + 0.5;

    let shadows = ((0.12 - after(dark)) * 1.5).clamp(0.0, 0.3);
    let too_bright = 1.0 - share_below(&counts, total, (0.98 - 0.5) / contrast + 0.5, gain);
    let highlights = -((too_bright - 0.01) * 4.0).clamp(0.0, 0.4);

    Some(Exposure {
        exposure: rounded(gain.log2(), 2),
        contrast: 1.0 + visible(contrast - 1.0),
        highlights: visible(highlights),
        shadows: visible(shadows),
    })
}

/// Share of the pixels that are darker than `limit` after the exposure.
fn share_below(counts: &[u32; 256], total: u32, limit: f64, gain: f64) -> f64 {
    let below = counts
        .iter()
        .enumerate()
        .filter(|(level, _)| *level as f64 / 255.0 * gain < limit);
    below.map(|(_, count)| *count as f64).sum::<f64>() / total as f64
}

/// Areas that are nearly gray show the color of the light.
fn color(image: &RgbImage) -> Option<Color> {
    let mut sums = [0f64; 3];
    let mut found = 0u32;
    for pixel in image.pixels() {
        let [r, g, b] = pixel.0;
        let (low, high) = (r.min(g).min(b), r.max(g).max(b));
        // Neither dark noise nor clipped highlights.
        if !(40..=245).contains(&high) || (high - low) as f64 > 0.3 * high as f64 {
            continue;
        }
        for (sum, value) in sums.iter_mut().zip(pixel.0) {
            *sum += value as f64;
        }
        found += 1;
    }
    if (found as f64) < 0.08 * image.pixels().len() as f64 || found == 0 {
        return None;
    }
    let [r, g, b] = sums;
    // The renderer multiplies red by 1 + t/4 and blue by 1 - t/4, green by 1 - n/5 and
    // the others by 1 + n/10. These values would make the average gray.
    let warmth = b / r;
    let temperature = 4.0 * (warmth - 1.0) / (warmth + 1.0);
    let greenness = r * (1.0 + temperature / 4.0) / g;
    let tint = (1.0 - greenness) / (0.2 + 0.1 * greenness);
    // Only a part of it, since evening light and wooden walls are meant to be warm.
    Some(Color {
        temperature: visible((0.6 * temperature).clamp(-0.4, 0.4)),
        tint: visible((0.6 * tint).clamp(-0.3, 0.3)),
    })
}

/// A photo that leans more than this does so on purpose.
const MAX_ANGLE: f64 = 7.5;
/// Beyond the limit, so that an angle there is seen as one and not as the limit.
const SEARCHED: i32 = 40;
const ANGLE_STEP: f64 = 0.25;
/// Lines need no more, and take four times as long with twice as many pixels.
const LINES_EDGE: u32 = 512;
/// How much lines lean at the border of the photo, which run together. In steps.
const CONVERGENCE_STEPS: i32 = 10;
const CONVERGENCE_STEP: f32 = 0.06;
/// How far the direction of an edge may be from that of its line.
const SPREAD: f32 = 0.05;

/// What the lines in one direction, level or upright, say about the angle.
struct Lines {
    angle: f64,
    /// How much those at the border lean against the one in the middle.
    convergence: f64,
    /// How much better the angle is than any that is not beside it.
    lead: f64,
    /// How much better it is than most angles. In a forest, all are the same.
    clarity: f64,
    /// Which part of the edges in this direction lies on such lines.
    share: f64,
}

/// What it takes to make the lines of a photo straight.
#[derive(Default)]
struct Straight {
    angle: Option<f64>,
    converging: bool,
}

/// By how many degrees the renderer has to turn the photo so that its lines are level or upright.
///
/// Upright lines decide. If the camera looks up, they run together, but the one in the middle
/// still stands. Level lines do not have this: those of a wall seen from the side lean although
/// the photo is straight. So they only count if all are parallel and nothing else is there, or if
/// a single one goes across the photo, with something brighter on its one side than on the other.
/// Whatever is not certain is left out, since a photo that was turned the wrong way is worse
/// than one that nobody turned.
fn straight(image: &RgbImage) -> Straight {
    let gray = small(image);
    let (width, height) = gray.dimensions();
    if width.min(height) < 100 {
        return Straight::default();
    }
    let [level, upright] = edges(&gray);
    let weight = |edges: &[Edge]| edges.iter().map(|edge| edge.weight as f64).sum::<f64>();
    let all = weight(&level) + weight(&upright);
    let (across, down) = (width as f32 / 2.0, height as f32 / 2.0);

    let standing =
        lines(&upright, across, down, CONVERGENCE_STEPS).filter(|_| weight(&upright) > 0.1 * all);
    let certain = |found: &Lines| found.lead > 1.2 && found.clarity > 1.8 && found.share > 0.25;
    let converging = standing
        .as_ref()
        .is_some_and(|found| certain(found) && found.convergence.abs() > 0.05)
        || meet_above(&gray) > 0.24;
    let parallel = || {
        // Without anything upright, they are the waves of calm water, which run as they like.
        if weight(&level) < 0.1 * all || weight(&upright) < 0.02 * all {
            return None;
        }
        let convergence = lines(&level, down, across, CONVERGENCE_STEPS)?.convergence;
        let found = lines(&level, down, across, 0)?;
        let certain = found.lead > 1.5
            && found.clarity > 2.5
            && found.share > 0.4
            && convergence.abs() < 0.07;
        certain.then_some(found.angle)
    };
    // The edge of a roof can be as long. It has upright lines below it.
    let building = standing.as_ref().is_some_and(|found| found.share > 0.18);
    let skyline = || {
        let found = horizon(&gray, &level).filter(|_| !building)?;
        let certain = found.cover > 0.65
            && found.cover > 1.4 * found.second
            && found.sides > 0.8
            && found.bend < 1.5
            // A road beside the photo leans more.
            && found.angle.abs() < 7.0;
        certain.then_some(found.angle)
    };
    let angle = standing
        .filter(|found| certain(found) && found.convergence.abs() < 0.4)
        .map(|found| found.angle)
        .or_else(parallel)
        .or_else(skyline)
        .map(|angle| rounded(angle, 1))
        .filter(|angle| (0.3..=MAX_ANGLE).contains(&angle.abs()));
    Straight { angle, converging }
}

/// A place where the brightness changes, seen along its line.
struct Edge {
    /// Across the line and along it, from the middle of the photo.
    position: f32,
    along: f32,
    /// How much the position changes along the line.
    slope: f32,
    weight: f32,
    /// Whether it is brighter below a level line, or right of an upright one.
    rising: bool,
}

/// The brightness of the photo, as large as the search for lines needs it.
fn small(image: &RgbImage) -> GrayImage {
    let (width, height) = photo::fit(image.width(), image.height(), LINES_EDGE);
    let gray = imageops::grayscale(image);
    let gray = imageops::resize(&gray, width, height, imageops::FilterType::Triangle);
    imageops::blur(&gray, 0.8)
}

/// The strongest edges of the photo that are more or less level, and those that are upright.
fn edges(gray: &GrayImage) -> [Vec<Edge>; 2] {
    let (width, height) = (gray.width() as usize, gray.height() as usize);
    // The border has edges of its own.
    const BORDER: usize = 4;
    let at = |x: usize, y: usize| gray.as_raw()[y * width + x] as f32;
    let mut gradients = Vec::with_capacity(width * height);
    for y in BORDER..height - BORDER {
        for x in BORDER..width - BORDER {
            let across = (at(x + 1, y) - at(x - 1, y)) / 2.0;
            let down = (at(x, y + 1) - at(x, y - 1)) / 2.0;
            gradients.push((x as f32, y as f32, across, down, across.hypot(down)));
        }
    }
    let mut strengths: Vec<f32> = gradients.iter().map(|g| g.4).collect();
    let fifth = strengths.len() * 4 / 5;
    let threshold = (*strengths.select_nth_unstable_by(fifth, f32::total_cmp).1).max(4.0);

    let (middle_x, middle_y) = (width as f32 / 2.0, height as f32 / 2.0);
    let mut found: [Vec<Edge>; 2] = Default::default();
    for (x, y, across, down, strength) in gradients {
        if strength <= threshold {
            continue;
        }
        // Strong edges do not count for much more, or a single one would decide.
        let weight = strength.min(3.0 * threshold) / threshold;
        if across.abs() < down.abs() * 0.7 {
            found[0].push(Edge {
                position: y - middle_y,
                along: x - middle_x,
                slope: -across / down,
                weight,
                rising: down > 0.0,
            });
        } else if down.abs() < across.abs() * 0.7 {
            found[1].push(Edge {
                position: x - middle_x,
                along: middle_y - y,
                slope: down / across,
                weight,
                rising: across > 0.0,
            });
        }
    }
    found
}

/// Which part of the edges points to one spot above the photo, from both sides, as the walls do
/// if somebody looks up at them. They lean too much for `lines`.
///
/// Spots below the photo do not count: the furrows of a field and the edges of a road meet there.
fn meet_above(gray: &GrayImage) -> f32 {
    let (width, height) = (gray.width() as usize, gray.height() as usize);
    let at = |x: usize, y: usize| gray.as_raw()[y * width + x] as f32;
    let (across, down) = (width as f32 / 2.0, height as f32 / 2.0);
    let mut edges = Vec::new();
    for y in 1..height - 1 {
        for x in 1..width - 1 {
            let slope_x = at(x + 1, y - 1) + 2.0 * at(x + 1, y) + at(x + 1, y + 1)
                - at(x - 1, y - 1)
                - 2.0 * at(x - 1, y)
                - at(x - 1, y + 1);
            let slope_y = at(x - 1, y + 1) + 2.0 * at(x, y + 1) + at(x + 1, y + 1)
                - at(x - 1, y - 1)
                - 2.0 * at(x, y - 1)
                - at(x + 1, y - 1);
            let strength = slope_x.hypot(slope_y);
            if strength >= 120.0 {
                let place = (x as f32 - across, y as f32 - down);
                let normal = (slope_x / strength, slope_y / strength);
                edges.push((place, normal, strength.min(400.0)));
            }
        }
    }
    // A few edges point anywhere.
    if edges.len() < 1000 {
        return 0.0;
    }
    let all: f32 = edges.iter().map(|edge| edge.2).sum();
    let half = across.max(down);
    let mut best = 0f32;
    for above in [0.7, 0.8, 0.9, 1.0, 1.15, 1.3, 1.5, 1.75, 2.0, 2.4] {
        for aside in -8..=8 {
            let spot = (aside as f32 * 0.1 * half, -above * down);
            let (mut on, mut left, mut right) = (0f32, 0f32, 0f32);
            for &((x, y), normal, weight) in &edges {
                let (to_x, to_y) = (spot.0 - x, spot.1 - y);
                let distance = to_x.hypot(to_y).max(1.0);
                if (to_x * normal.0 + to_y * normal.1).abs() >= SPREAD * distance {
                    continue;
                }
                on += weight;
                match to_x / to_y.abs().max(1.0) {
                    lean if lean > 0.12 => left += weight,
                    lean if lean < -0.12 => right += weight,
                    _ => {}
                }
            }
            best = best.max(on.min(4.0 * left.min(right)) / all);
        }
    }
    best
}

/// Finds the angle at which most edges lie on common lines.
///
/// Edges are moved along their line to the middle of the photo, for every angle and every
/// convergence. At the right ones, those of a line all arrive at the same spot, which the sum
/// of squares rewards. `half` is half of the photo across the lines, `reach` along them. Without
/// `convergences`, the lines have to be parallel.
fn lines(edges: &[Edge], half: f32, reach: f32, convergences: i32) -> Option<Lines> {
    let angles = (2 * SEARCHED + 1) as usize;
    let spots = (2.0 * half) as usize + 4;
    let slants: Vec<f32> = (-SEARCHED..=SEARCHED)
        .map(|step| (step as f32 * ANGLE_STEP as f32).to_radians().tan())
        .collect();
    let step_of = |slant: f32| slant.atan().to_degrees() / ANGLE_STEP as f32;

    // For every angle: the score, the convergence it belongs to, and the weight on its lines.
    let mut best = vec![(0f64, 0f64, 0f64); angles];
    let mut sums = vec![0f32; spots * angles];
    // Parallel lines come first: a few lines fit nearly as well to many convergences.
    let steps = (0..=2 * convergences).map(|n| if n % 2 == 0 { n / 2 } else { -(n + 1) / 2 });
    for step in steps {
        let convergence = step as f32 * CONVERGENCE_STEP;
        let grows = convergence / half;
        // The lines would meet in the photo or close to it.
        if 1.0 - grows.abs() * reach < 0.25 {
            continue;
        }
        sums.fill(0.0);
        for edge in edges {
            let scale = 1.0 + grows * edge.along;
            // Only angles at which a line runs in the direction of this edge.
            let slant = edge.slope * scale - grows * edge.position;
            let first = (step_of(slant - SPREAD * scale).ceil() as i32).max(-SEARCHED);
            let last = (step_of(slant + SPREAD * scale).floor() as i32).min(SEARCHED);
            for index in first..=last {
                let row = (index + SEARCHED) as usize;
                let spot = (edge.position - slants[row] * edge.along) / scale + half + 1.5;
                if spot >= 0.0 && (spot as usize) < spots {
                    sums[row * spots + spot as usize] += edge.weight;
                }
            }
        }
        for (row, best) in sums.chunks_exact(spots).zip(best.iter_mut()) {
            let score = row.iter().map(|sum| (sum * sum) as f64).sum::<f64>();
            if score > 1.05 * best.0 {
                let weight = row.iter().sum::<f32>() as f64;
                *best = (score, convergence as f64, weight);
            }
        }
    }

    let top = (0..angles).max_by(|a, b| best[*a].0.total_cmp(&best[*b].0))?;
    if best[top].0 == 0.0 || top == 0 || top + 1 == angles {
        return None;
    }
    let mut sorted: Vec<f64> = best.iter().map(|best| best.0).collect();
    sorted.sort_by(f64::total_cmp);
    let apart = |index: &usize| index.abs_diff(top) > 8;
    let second = (0..angles).filter(apart).map(|index| best[index].0);
    // The top of the parabola through the best angle and its neighbours.
    let (before, behind) = (best[top - 1].0, best[top + 1].0);
    let bend = before - 2.0 * best[top].0 + behind;
    let shift = if bend < 0.0 {
        (before - behind) / (2.0 * bend)
    } else {
        0.0
    };
    let all: f64 = edges.iter().map(|edge| edge.weight as f64).sum();
    Some(Lines {
        angle: (top as f64 - SEARCHED as f64 + shift) * ANGLE_STEP,
        convergence: best[top].1,
        lead: best[top].0 / second.fold(1.0, f64::max),
        clarity: best[top].0 / sorted[angles / 2].max(1.0),
        share: best[top].2 / all,
    })
}

/// A single line across the photo, like the one between the sea and the sky.
struct Horizon {
    angle: f64,
    /// Over which part of the width it can be seen.
    cover: f64,
    /// The same for the longest line that is not beside it and has another angle.
    second: f64,
    /// How far its edges are from a straight line on average, in pixels.
    bend: f64,
    /// Over which part of the width one side is brighter than the other, and always the same.
    sides: f64,
}

/// Finds the line that can be seen over most of the width, with something else on each side.
///
/// Waves and clouds have many edges, but they are short, and at the next one it is brighter
/// below instead of above. A horizon stays the same on its whole way.
fn horizon(gray: &GrayImage, edges: &[Edge]) -> Option<Horizon> {
    let (reach, half) = (gray.width() as f32 / 2.0, gray.height() as f32 / 2.0);
    let angles = (2 * SEARCHED + 1) as usize;
    let spots = (2.0 * half) as usize + 4;
    let slants: Vec<f32> = (-SEARCHED..=SEARCHED)
        .map(|step| (step as f32 * ANGLE_STEP as f32).to_radians().tan())
        .collect();
    // For every angle and spot, also by which side is brighter: one bit for each part of the
    // width in which there is an edge.
    let mut seen = vec![0u64; angles * 2 * spots];
    for edge in edges {
        for (row, slant) in slants.iter().enumerate() {
            let spot = edge.position - slant * edge.along + half + 1.5;
            if (edge.slope - slant).abs() <= SPREAD && spot >= 0.0 && (spot as usize) < spots {
                let row = 2 * row + edge.rising as usize;
                seen[row * spots + spot as usize] |= 1 << part_of(edge, reach);
            }
        }
    }

    // The foam in front of a beach can be as long as the horizon, so the longest lines are
    // compared.
    let mut longest: Vec<(u32, usize)> = seen
        .iter()
        .enumerate()
        .map(|(place, seen)| (seen.count_ones(), place))
        .filter(|(parts, _)| *parts >= PARTS / 2)
        .collect();
    longest.sort_unstable_by(|a, b| b.cmp(a));
    let mut tried: Vec<(usize, usize)> = Vec::new();
    let mut found: Option<Horizon> = None;
    for (_, place) in longest {
        let (row, spot) = (place / (2 * spots), place % (2 * spots));
        let beside = |(other, at): &(usize, usize)| {
            other.abs_diff(row) <= 4 && (at % spots).abs_diff(spot % spots) <= 6
        };
        if tried.iter().any(beside) {
            continue;
        }
        tried.push((row, spot));
        let start = (spot % spots) as f32 - half - 1.0;
        let line = fitted(gray, edges, spot >= spots, start as f64, slants[row] as f64);
        let better = |line: &Horizon| {
            found
                .as_ref()
                .is_none_or(|best| line.cover * line.sides > best.cover * best.sides)
        };
        if let Some(line) = line.filter(better) {
            let others = seen.chunks_exact(2 * spots).enumerate();
            let others = others.filter(|(other, _)| other.abs_diff(row) > 8);
            let second = others
                .flat_map(|(_, row)| row)
                .map(|seen| seen.count_ones());
            let second = second.max().unwrap_or(0) as f64 / PARTS as f64;
            found = Some(Horizon { second, ..line });
        }
        if tried.len() == 6 {
            break;
        }
    }
    found
}

/// Into how many parts the width is divided, to see how far a line goes.
const PARTS: u32 = 64;

fn part_of(edge: &Edge, reach: f32) -> u32 {
    let part = (edge.along / reach + 1.0) / 2.0 * PARTS as f32;
    (part as u32).min(PARTS - 1)
}

/// The line through the edges beside the one that starts like this, and how good it is.
fn fitted(
    gray: &GrayImage,
    edges: &[Edge],
    rising: bool,
    mut start: f64,
    mut slope: f64,
) -> Option<Horizon> {
    let (reach, half) = (gray.width() as f64 / 2.0, gray.height() as f64 / 2.0);
    let (mut cover, mut bend) = (0u64, 0.0);
    // More exactly each time.
    for near in [4.0, 3.0, 2.5, 2.5] {
        let mut sums = [0f64; 5];
        cover = 0;
        bend = 0.0;
        for edge in edges.iter().filter(|edge| edge.rising == rising) {
            let (x, y, weight) = (edge.along as f64, edge.position as f64, edge.weight as f64);
            let off = y - start - slope * x;
            if off.abs() > near || (edge.slope as f64 - slope).abs() > 2.0 * SPREAD as f64 {
                continue;
            }
            for (sum, value) in sums.iter_mut().zip([1.0, x, y, x * x, x * y]) {
                *sum += weight * value;
            }
            bend += weight * off * off;
            cover |= 1 << part_of(edge, reach as f32);
        }
        let [n, x, y, xx, xy] = sums;
        let spread = n * xx - x * x;
        if spread <= 0.0 {
            return None;
        }
        slope = (n * xy - x * y) / spread;
        start = (y - slope * x) / n;
        bend = (bend / n).sqrt();
    }

    // How bright a band beside the line is, without the line itself.
    let band = |part: u32, first: i32| {
        let (mut sum, mut count) = (0.0, 0.0);
        for step in 0..4 {
            let x = (part as f64 + (step as f64 + 0.5) / 4.0) / PARTS as f64 * 2.0 * reach;
            for away in first..first + 6 {
                let y = start + slope * (x - reach) + away as f64 + half;
                if y >= 0.0 && y < gray.height() as f64 {
                    sum += gray.get_pixel(x as u32, y as u32).0[0] as f64;
                    count += 1.0;
                }
            }
        }
        sum / count
    };
    let sides = (0..PARTS).filter(|part| {
        let [far_above, above, below, far_below] = [-14, -8, 3, 9].map(|at| band(*part, at));
        // Water that only becomes darker towards the shore has no such step.
        let step = below - above - (above - far_above) - (far_below - below);
        (if rising { step } else { -step }) > 2.0
    });
    Some(Horizon {
        angle: slope.atan().to_degrees(),
        cover: cover.count_ones() as f64 / PARTS as f64,
        second: 0.0,
        bend,
        sides: sides.count() as f64 / PARTS as f64,
    })
}

fn crop(rotation: f64, width: f64, height: f64) -> Crop {
    let (sin, cos) = rotation.abs().to_radians().sin_cos();
    let shape = (width / height).max(height / width);
    let side = 1.0 / (cos + sin * shape);
    // A little less, against a line of empty pixels.
    let side = (side * 0.998 * 1e4).floor() / 1e4;
    let start = (1.0 - side) / 2.0;
    Crop {
        rotation,
        rect: Rect {
            x: start,
            y: start,
            width: side,
            height: side,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgb;

    fn angle(image: &RgbImage) -> Option<f64> {
        straight(image).angle
    }

    fn suggestion(image: RgbImage) -> Suggestion {
        let mut png = std::io::Cursor::new(Vec::new());
        image.write_to(&mut png, image::ImageFormat::Png).unwrap();
        suggest(png.get_ref(), None).unwrap()
    }

    /// Values from `low` to `high` in all parts of the image.
    fn ramp(low: f64, high: f64, tone: [f64; 3]) -> RgbImage {
        RgbImage::from_fn(240, 160, |x, _| {
            let level = low + (high - low) * x as f64 / 239.0;
            Rgb(tone.map(|factor| (level * factor * 255.0).round().min(255.0) as u8))
        })
    }

    /// A pattern of 600 × 400 around the middle, with soft edges like those in a photo.
    fn drawn(level: impl Fn(f64, f64) -> u8) -> RgbImage {
        RgbImage::from_fn(600, 400, |x, y| {
            let parts = (0..16).map(|part| {
                let (across, down) = ((part % 4) as f64 / 4.0, (part / 4) as f64 / 4.0);
                level(x as f64 + across - 300.0, y as f64 + down - 200.0) as u32
            });
            Rgb([(parts.sum::<u32>() / 16) as u8; 3])
        })
    }

    /// A wall of bricks, turned counterclockwise.
    fn bricks(degrees: f64) -> RgbImage {
        let (sin, cos) = degrees.to_radians().sin_cos();
        drawn(|x, y| {
            let (u, v) = (x * cos - y * sin + 1000.0, x * sin + y * cos + 1000.0);
            let joint = v % 25.0 < 3.0 || (u + (v / 25.0).floor() * 30.0) % 60.0 < 3.0;
            if joint {
                200
            } else {
                110
            }
        })
    }

    #[test]
    fn a_good_photo_stays_as_it_is() {
        let result = suggestion(ramp(0.0, 0.98, [1.0; 3]));
        assert!(result.crop.is_none());
        let color = result.color.unwrap();
        assert_eq!((color.temperature, color.tint), (0.0, 0.0));
        let exposure = result.exposure.map_or(0.0, |e| e.exposure);
        assert_eq!(exposure, 0.0);
    }

    #[test]
    fn dark_photos_become_brighter_and_bright_ones_darker() {
        let dark = suggestion(ramp(0.0, 0.4, [1.0; 3])).exposure.unwrap();
        assert!(dark.exposure > 0.4, "{dark:?}");
        let bright = suggestion(ramp(0.6, 1.0, [1.0; 3])).exposure.unwrap();
        assert!(bright.exposure < -0.1, "{bright:?}");
        let dim = suggestion(ramp(0.0, 0.65, [1.0; 3])).exposure.unwrap();
        assert!(
            dim.exposure > 0.2 && dim.exposure < dark.exposure,
            "{dim:?}"
        );
        let flat = suggestion(ramp(0.35, 0.65, [1.0; 3])).exposure.unwrap();
        assert!(flat.contrast > 1.15, "{flat:?}");
    }

    #[test]
    fn a_tone_is_reduced_but_strong_colors_do_not_count() {
        let warm = suggestion(ramp(0.2, 0.8, [1.1, 1.0, 0.85])).color.unwrap();
        assert!(warm.temperature < -0.1, "{warm:?}");
        let green = suggestion(ramp(0.2, 0.8, [0.9, 1.0, 0.9])).color.unwrap();
        assert!(
            green.tint > 0.1 && green.temperature.abs() < 0.03,
            "{green:?}"
        );
        assert!(suggestion(ramp(0.2, 0.8, [1.0, 0.3, 0.1])).color.is_none());
    }

    #[test]
    fn lines_become_level() {
        for degrees in [-6.0, -1.5, 0.0, 2.0, 7.0] {
            let found = angle(&bricks(degrees)).unwrap_or(0.0);
            assert!(
                (found.abs() - f64::abs(degrees)).abs() < 0.2,
                "{degrees}: {found}"
            );
            assert!(found * degrees <= 0.0, "{degrees}: {found}");
        }
    }

    /// A wall with upright columns and joints that lean, as if seen from the side, turned
    /// counterclockwise. `together` lets the columns run together towards the top.
    fn facade(degrees: f64, joints: f64, together: f64) -> RgbImage {
        let (sin, cos) = degrees.to_radians().sin_cos();
        drawn(|x, y| {
            let (u, v) = (x * cos - y * sin, x * sin + y * cos);
            let column = u / (1.0 + together * v / 200.0) + 1000.0;
            let joint = v + u * joints.to_radians().tan() + 1000.0;
            let dark = column % 40.0 < 14.0 || joint % 50.0 < 4.0;
            if dark {
                70
            } else {
                190
            }
        })
    }

    #[test]
    fn a_wall_seen_from_the_side_is_not_tilted() {
        for joints in [-6.0, 6.0] {
            assert_eq!(angle(&facade(0.0, joints, 0.0)), None);
            let found = angle(&facade(-3.0, joints, 0.0)).unwrap();
            assert!((found - 3.0).abs() < 0.3, "{found}");
        }
    }

    /// Lines that all point to one spot, which is above the photo for `side` -1 and below for 1.
    fn rays(side: f64) -> RgbImage {
        drawn(|x, y| {
            let lean = x.atan2(side * 240.0 - y).to_degrees() + 1000.0;
            if lean % 5.0 < 2.0 {
                70
            } else {
                190
            }
        })
    }

    #[test]
    fn walls_seen_from_below_run_together_but_furrows_do_not() {
        assert!(straight(&rays(-1.0)).converging);
        assert!(!straight(&rays(1.0)).converging);
    }

    #[test]
    fn upright_lines_that_run_together_do_not_tilt_the_photo() {
        assert_eq!(angle(&facade(0.0, 0.0, 0.2)), None);
        assert!(straight(&facade(0.0, 0.0, 0.2)).converging);
        assert!(straight(&facade(-3.0, 0.0, -0.2)).converging);
        assert!(!straight(&facade(0.0, 6.0, 0.0)).converging);
        assert!(!straight(&bricks(2.0)).converging);
        for degrees in [-4.0, 4.0] {
            let found = angle(&facade(degrees, 0.0, 0.2)).unwrap();
            assert!((found + degrees).abs() < 0.4, "{degrees}: {found}");
        }
    }

    #[test]
    fn a_horizon_becomes_level() {
        let sea = drawn(|x, y| {
            let edge = x * 2f64.to_radians().tan() - 20.0;
            if y < edge {
                200
            } else {
                70
            }
        });
        let found = angle(&sea).unwrap();
        assert!((found - 2.0).abs() < 0.2, "{found}");
    }

    /// Water with short waves that run in all directions, turned clockwise. `sky` is how bright
    /// it is above the horizon.
    fn sea(degrees: f64, sky: u8) -> RgbImage {
        let (sin, cos) = degrees.to_radians().sin_cos();
        drawn(|x, y| {
            let (u, v) = (x * cos + y * sin, y * cos - x * sin + 40.0);
            if v < 0.0 {
                // Clouds.
                let cloud = (u / 37.0).sin() * (v / 11.0 + u / 90.0).sin() > 0.75;
                return if cloud { sky - 40 } else { sky };
            }
            let (column, row) = ((u / 45.0).floor(), (v / 14.0).floor());
            let lean = ((column * 7.0 + row * 13.0).sin() * 14.0)
                .to_radians()
                .tan();
            let wave = (v % 14.0 - 7.0 - (u.rem_euclid(45.0) - 22.0) * lean).abs() < 2.0;
            if wave {
                150
            } else {
                90
            }
        })
    }

    #[test]
    fn a_horizon_counts_beside_waves_and_clouds() {
        for degrees in [-6.0, -2.0, 3.0, 5.0] {
            let found = angle(&sea(degrees, 215)).unwrap();
            assert!((found - degrees).abs() < 0.3, "{degrees}: {found}");
        }
        assert_eq!(angle(&sea(0.0, 215)), None);
    }

    #[test]
    fn waves_alone_do_not_tilt_the_photo() {
        // Long waves of one direction, on water that becomes darker towards the shore.
        let water = drawn(|x, y| {
            let shift = ((x / 50.0).floor() * 5.0).sin() * 3.0;
            let wave = (y + x * 5f64.to_radians().tan() + shift + 1000.0) % 40.0 < 3.0;
            let ground = 160.0 - y / 4.0;
            (if wave { ground - 30.0 } else { ground }) as u8
        });
        assert_eq!(angle(&water), None);
    }

    #[test]
    fn uncertain_angles_are_left_out() {
        // Slanted lines without anything upright.
        let roof = drawn(|x, y| {
            let line = y + x * 25f64.to_radians().tan() + 1000.0;
            if line % 30.0 < 8.0 {
                60
            } else {
                180
            }
        });
        assert_eq!(angle(&roof), None);
        // As far as this, a photo is meant to lean.
        assert_eq!(angle(&bricks(9.0)), None);
    }

    /// Shows how far off the angle is for photos of your own that were straight, turned by
    /// known angles: `PHOTOS=folder cargo test --release -- --ignored --nocapture table`.
    #[test]
    #[ignore]
    fn table_of_errors() {
        let folder = std::env::var("PHOTOS").expect("PHOTOS names the folder");
        let mut paths: Vec<_> = std::fs::read_dir(folder)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .filter(|path| path.extension().is_some_and(|end| end == "jpg"))
            .collect();
        paths.sort();
        for path in paths {
            let image = photo::open(&std::fs::read(&path).unwrap(), 0)
                .unwrap()
                .image;
            let image = photo::flatten(image);
            let (width, height) = photo::fit(image.width(), image.height(), 1400);
            let image = photo::resize(&image, width, height).unwrap();
            print!("{:<20}", path.file_stem().unwrap().to_string_lossy());
            for degrees in -5..=5 {
                match angle(&turned(&image, degrees as f64)) {
                    Some(found) => print!("{:>7.1}", found),
                    None => print!("{:>7}", "-"),
                }
            }
            println!();
        }
    }

    /// The middle of a photo, turned clockwise, without empty corners.
    fn turned(image: &RgbImage, degrees: f64) -> RgbImage {
        let (sin, cos) = degrees.to_radians().sin_cos();
        let (width, height) = (image.width() as f64, image.height() as f64);
        let side = crop(5.0, width, height).rect.width;
        let part = ((width * side) as u32, (height * side) as u32);
        RgbImage::from_fn(part.0, part.1, |x, y| {
            let (x, y) = (
                x as f64 - part.0 as f64 / 2.0,
                y as f64 - part.1 as f64 / 2.0,
            );
            let from = (
                (x * cos + y * sin + width / 2.0).clamp(0.0, width - 1.0),
                (y * cos - x * sin + height / 2.0).clamp(0.0, height - 1.0),
            );
            imageops::interpolate_bilinear(image, from.0 as f32, from.1 as f32).unwrap()
        })
    }

    #[test]
    fn the_renderer_turns_the_photo_the_right_way() {
        let tilted = bricks(3.0);
        let mut png = std::io::Cursor::new(Vec::new());
        tilted.write_to(&mut png, image::ImageFormat::Png).unwrap();
        let suggestion = suggest(png.get_ref(), None).unwrap();
        let edits = format!(
            r#"{{"crop":{}}}"#,
            serde_json::to_string(&suggestion.crop.unwrap()).unwrap()
        );
        let photo = photo::open(png.get_ref(), 0).unwrap();
        let level = photo::render(photo, Some(&edits), None, None).unwrap();
        assert!(level.width < 600 && level.height < 400);
        let level = RgbImage::from_raw(level.width, level.height, level.pixels).unwrap();
        assert_eq!(angle(&level), None);
        // No empty corners.
        assert!(level.pixels().all(|pixel| pixel.0[0] > 60));
    }

    #[test]
    fn nothing_to_go_by() {
        let plain = suggestion(RgbImage::from_pixel(300, 200, Rgb([128; 3])));
        assert!(plain.exposure.is_none() && plain.crop.is_none());
        assert_eq!(plain.color.unwrap().temperature, 0.0);
        let tiny = suggestion(RgbImage::from_pixel(1, 1, Rgb([5, 9, 200])));
        assert!(tiny.crop.is_none());
    }
}
