//! Suggests adjustments for a photo from its brightness, its colors and its lines.
//!
//! The values undo what the renderer does in `operations.rs`, in the same order:
//! exposure, contrast, highlights and shadows, then the color balance.

use crate::film::Film;
use crate::photo;
use image::{imageops, RgbImage};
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
    Ok(Suggestion {
        exposure: exposure(&image),
        color: color(&image),
        crop: angle(&image).map(|rotation| crop(rotation, width as f64, height as f64)),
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

const MAX_ANGLE: f64 = 10.0;
const ANGLE_STEP: f64 = 0.25;
/// Below, edges run in all directions, as in a forest.
const MIN_CLARITY: f64 = 1.2;

/// By how many degrees the renderer has to turn the photo so that its lines are level or upright.
///
/// Edges are projected onto an axis for every angle. At the right one, those of a line
/// all fall on the same spot, which the sum of squares rewards.
fn angle(image: &RgbImage) -> Option<f64> {
    let gray = imageops::grayscale(image);
    let gray = imageops::blur(&gray, 0.8);
    let (width, height) = (gray.width() as usize, gray.height() as usize);
    // The border has edges of its own.
    const BORDER: usize = 4;
    if width.min(height) < 100 {
        return None;
    }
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

    // Position across and along the line, and weight. Strong edges do not count for
    // much more, or a single one would decide.
    let slant = 14f32.to_radians().tan();
    let (middle_x, middle_y) = (width as f32 / 2.0, height as f32 / 2.0);
    let mut lines: [Vec<[f32; 3]>; 2] = Default::default();
    for (x, y, across, down, strength) in gradients {
        if strength <= threshold {
            continue;
        }
        let weight = strength.min(3.0 * threshold) / threshold;
        if across.abs() < down.abs() * slant {
            lines[0].push([y - middle_y, x - middle_x, weight]);
        } else if down.abs() < across.abs() * slant {
            lines[1].push([x - middle_x, middle_y - y, weight]);
        }
    }

    let steps = (MAX_ANGLE / ANGLE_STEP) as i32;
    let reach = middle_x.hypot(middle_y).ceil() + 1.0;
    let mut sums = vec![0f32; 2 * reach as usize + 1];
    let scores: Vec<f64> = (-steps..=steps)
        .map(|step| {
            let (sin, cos) = (step as f32 * ANGLE_STEP as f32).to_radians().sin_cos();
            let score = |points: &Vec<[f32; 3]>| {
                sums.fill(0.0);
                for [position, along, weight] in points {
                    let spot = position * cos - along * sin + reach + 0.5;
                    sums[spot as usize] += weight;
                }
                sums.iter().map(|sum| (sum * sum) as f64).sum::<f64>()
            };
            lines.iter().map(score).sum()
        })
        .collect();

    let best = (0..scores.len()).max_by(|a, b| scores[*a].total_cmp(&scores[*b]))?;
    // At the end of the range, the best angle probably lies beyond it.
    if best < 4 || best + 4 >= scores.len() {
        return None;
    }
    let mut sorted = scores.clone();
    sorted.sort_by(f64::total_cmp);
    if scores[best] < MIN_CLARITY * sorted[sorted.len() / 2] {
        return None;
    }
    // The top of the parabola through the best angle and its neighbours.
    let (before, top, behind) = (scores[best - 1], scores[best], scores[best + 1]);
    let bend = before - 2.0 * top + behind;
    let shift = if bend < 0.0 {
        (before - behind) / (2.0 * bend)
    } else {
        0.0
    };
    let angle = (best as f64 - steps as f64 + shift) * ANGLE_STEP;
    let angle = rounded(angle, 1);
    (angle.abs() >= 0.3).then_some(angle)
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

    /// A wall of bricks, turned counterclockwise.
    fn bricks(degrees: f64) -> RgbImage {
        let (sin, cos) = degrees.to_radians().sin_cos();
        RgbImage::from_fn(600, 400, |x, y| {
            let (x, y) = (x as f64 - 300.0, y as f64 - 200.0);
            let (u, v) = (x * cos - y * sin + 1000.0, x * sin + y * cos + 1000.0);
            let joint = v % 25.0 < 3.0 || (u + (v / 25.0).floor() * 30.0) % 60.0 < 3.0;
            Rgb(if joint { [200; 3] } else { [110; 3] })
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
