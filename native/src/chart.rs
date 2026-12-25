//! Color charts in photos, and profiles of films from them.

use crate::raw::Linear;
use crate::{film, photo, profile};
use color_profiles::chart::{self, Corners, Miss, Patch, Picture, Reading};
use color_profiles::color::{decode, encode, on_screen, times, Color, SRGB_TO_REC2020};
use color_profiles::fit;
use color_profiles::reference::{Edition, NAMES};
use serde::{Deserialize, Serialize};

/// Long edge of the picture in which a chart is looked for.
const USUAL: usize = 1200;
/// For small charts, which takes longer.
const CLOSER: usize = 2600;

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct Wanted {
    edition: Edition,
    /// Where the chart is, as shares of width and height, if the user knows better.
    corners: Option<Corners>,
    /// Whether to look for a small chart.
    closer: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Answer {
    /// None with corners, if they are not usable.
    miss: Option<Miss>,
    corners: Option<Corners>,
    /// Whether the chart was found, or shown by the user.
    found: bool,
    reading: Option<Reading>,
    names: [&'static str; 24],
    /// Encoded sRGB of the patches: as they should be, as the photo has them once gray is
    /// gray, and as they are with the calibration.
    wanted: Vec<Color>,
    measured: Vec<Color>,
    calibrated: Vec<Color>,
}

fn answer(
    size: (usize, usize),
    wanted: &str,
    small: impl Fn(usize) -> Result<(usize, usize, Vec<u8>), String>,
    at: impl Fn(usize, usize) -> Color + Sync,
) -> Result<String, String> {
    let wanted: Wanted =
        serde_json::from_str(wanted).map_err(|e| format!("invalid options: {e}"))?;
    let (width, height) = (size.0 as f64, size.1 as f64);
    let mut miss = None;
    let corners = match wanted.corners {
        Some(corners) => Some(corners),
        None => {
            let long_edge = if wanted.closer { CLOSER } else { USUAL };
            let (w, h, pixels) = small(long_edge)?;
            let picture = Picture {
                width: w,
                height: h,
                pixels: &pixels,
            };
            match chart::find(picture, wanted.edition) {
                Ok(found) => Some(found.corners.map(|[x, y]| [x / w as f64, y / h as f64])),
                Err(reason) => {
                    miss = Some(reason);
                    None
                }
            }
        }
    };
    let reading = corners.and_then(|corners| {
        let places = corners.map(|[x, y]| [x * width, y * height]);
        let patches = chart::read(size.0, size.1, at, &places)?;
        chart::examine(patches, &places, wanted.edition)
    });
    let should = wanted.edition.linear();
    let mut answer = Answer {
        miss,
        corners,
        found: wanted.corners.is_none() && corners.is_some(),
        reading: None,
        names: NAMES,
        wanted: should.map(on_screen).to_vec(),
        measured: Vec::new(),
        calibrated: Vec::new(),
    };
    if let Some(reading) = &reading {
        answer.measured = balanced(reading, &should);
        let colors = &reading.calibration.colors;
        answer.calibrated = colors.iter().map(|c| on_screen(*c)).collect();
    }
    answer.reading = reading;
    serde_json::to_string(&answer).map_err(|e| e.to_string())
}

/// As bright as the chart should be, to compare the colors.
fn balanced(reading: &Reading, wanted: &[Color; 24]) -> Vec<Color> {
    let white = reading.calibration.white;
    let colors: Vec<Color> = reading
        .patches
        .iter()
        .map(|p: &Patch| std::array::from_fn(|c| p.color[c] * white[c]))
        .collect();
    let mut factors: Vec<f64> = (0..24)
        .filter(|&i| reading.used[i])
        .map(|i| wanted[i][1] / colors[i][1].max(1e-6))
        .collect();
    factors.sort_by(f64::total_cmp);
    let factor = factors.get(factors.len() / 2).copied().unwrap_or(1.0);
    let shown = |c: &Color| on_screen(c.map(|v| v * factor));
    colors.iter().map(shown).collect()
}

pub fn in_raw(photo: &Linear, wanted: &str) -> Result<String, String> {
    let small = |long_edge: usize| {
        let small = photo.small(long_edge);
        // As bright as a usual picture, whatever the exposure was.
        let mut bright: Vec<u16> = small.pixels.iter().copied().skip(1).step_by(93).collect();
        bright.sort_unstable();
        let high = bright.get(bright.len() * 98 / 100).copied().unwrap_or(0);
        let scale = 1.0 / (high.max(256) as f64 * 1.15);
        let shown: Vec<u8> = (0..=u16::MAX)
            .map(|v| (encode((v as f64 * scale).min(1.0)) * 255.0 + 0.5) as u8)
            .collect();
        let pixels = small.pixels.iter().map(|&v| shown[v as usize]).collect();
        Ok((small.width, small.height, pixels))
    };
    let at = |x: usize, y: usize| {
        let i = (y * photo.width + x) * 3;
        std::array::from_fn(|c| photo.pixels[i + c] as f64 / 65535.0)
    };
    answer((photo.width, photo.height), wanted, small, at)
}

pub fn in_picture(bytes: &[u8], wanted: &str, adjustments: Option<&str>) -> Result<String, String> {
    let mut picture = photo::open(bytes, 0)?.image;
    if let Some(film) = film::of_edits(adjustments)? {
        picture = film.develop(picture);
    }
    let picture = photo::flatten(picture);
    let (width, height) = picture.dimensions();
    let small = |long_edge: usize| {
        let (w, h) = photo::fit(width, height, long_edge as u32 * 4 / 3);
        let small = photo::resize(&picture, w, h)?;
        Ok((w as usize, h as usize, small.into_raw()))
    };
    let light: Vec<f64> = (0..=255).map(|v| decode(v as f64 / 255.0)).collect();
    let at = |x: usize, y: usize| {
        let pixel = picture.get_pixel(x as u32, y as u32).0;
        times(&SRGB_TO_REC2020, pixel.map(|v| light[v as usize]))
    };
    answer((width as usize, height as usize), wanted, small, at)
}

/// A chart, once in the light of the camera and once as the picture that is wanted.
#[derive(Deserialize)]
struct Pair {
    /// Linear Rec. 2020.
    camera: Vec<Color>,
    /// Linear Rec. 2020 too, as `Patch::color` in the reading of a picture.
    picture: Vec<Color>,
    /// Patches that are covered or clipped are false.
    used: Vec<bool>,
}

#[derive(Deserialize)]
struct Pairs {
    charts: Vec<Pair>,
    /// Whether the film has colors. Found out if missing.
    color: Option<bool>,
}

#[derive(Serialize)]
struct Fitted {
    #[serde(flatten)]
    profile: fit::Fitted,
    color: bool,
    /// Encoded sRGB per chart and used patch: the picture, and what the profile makes.
    wanted: Vec<Vec<Color>>,
    shown: Vec<Vec<Color>>,
}

pub fn fit(charts: &str) -> Result<Option<String>, String> {
    let pairs: Pairs = serde_json::from_str(charts).map_err(|e| format!("invalid charts: {e}"))?;
    let charts: Vec<fit::Pairs> = pairs
        .charts
        .iter()
        .map(|pair| {
            let colors = pair.camera.iter().zip(&pair.picture).zip(&pair.used);
            let used = colors.filter(|(_, used)| **used);
            used.map(|((a, b), _)| (*a, on_screen(*b))).collect()
        })
        .collect();
    let color = pairs.color.unwrap_or_else(|| fit::has_color(&charts));
    let Some(profile) = fit::fit(&charts, profile::standard(), color) else {
        return Ok(None);
    };
    let ready = profile.look.ready(None);
    let shown = charts
        .iter()
        .zip(&profile.exposures)
        .map(|(chart, stops)| {
            let bright = stops.exp2();
            let one = |(light, _): &(Color, Color)| ready.shown(light.map(|v| v * bright));
            chart.iter().map(one).collect()
        })
        .collect();
    let wanted = charts
        .iter()
        .map(|chart| chart.iter().map(|(_, shown)| *shown).collect())
        .collect();
    let fitted = Fitted {
        color,
        wanted,
        shown,
        profile,
    };
    serde_json::to_string(&fitted)
        .map(Some)
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use color_profiles::drawn::{Dice, Scene};
    use serde_json::Value;

    fn drawn() -> (Scene, Vec<u8>) {
        let scene = Scene {
            stops: -0.4,
            noise: 0.004,
            ..Scene::default()
        };
        let pixels = scene.draw(&mut Dice(4)).0;
        (scene, pixels)
    }

    fn png(scene: &Scene, pixels: Vec<u8>) -> Vec<u8> {
        let (width, height) = (scene.width as u32, scene.height as u32);
        let picture = image::RgbImage::from_raw(width, height, pixels).unwrap();
        let mut file = std::io::Cursor::new(Vec::new());
        picture
            .write_to(&mut file, image::ImageFormat::Png)
            .unwrap();
        file.into_inner()
    }

    fn read(json: &str) -> Value {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn a_chart_is_read_in_raw_files_and_pictures() {
        let (scene, pixels) = drawn();
        let linear = Linear {
            width: scene.width,
            height: scene.height,
            pixels: pixels
                .as_chunks::<3>()
                .0
                .iter()
                .flat_map(|p| times(&SRGB_TO_REC2020, p.map(|v| decode(v as f64 / 255.0))))
                .map(|v| (v * 65535.0) as u16)
                .collect(),
        };
        let raw = read(&in_raw(&linear, "{}").unwrap());
        let picture = png(&scene, pixels);
        let picture = read(&in_picture(&picture, "{}", None).unwrap());
        for answer in [&raw, &picture] {
            assert_eq!(answer["found"], true);
            let average = answer["reading"]["calibration"]["average"]
                .as_f64()
                .unwrap();
            assert!(average < 1.5, "{average}");
            assert_eq!(answer["calibrated"].as_array().unwrap().len(), 24);
        }
        // With the corners, nothing has to be found.
        let wanted = serde_json::json!({ "corners": raw["corners"], "edition": "before2014" });
        let again = read(&in_raw(&linear, &wanted.to_string()).unwrap());
        assert_eq!(again["found"], false);
        assert!(again["reading"]["calibration"]["average"].as_f64().unwrap() > 0.3);
    }

    #[test]
    fn a_photo_without_a_chart_says_so() {
        let gray = Linear {
            width: 100,
            height: 80,
            pixels: vec![20_000; 100 * 80 * 3],
        };
        let answer = read(&in_raw(&gray, "{\"closer\": true}").unwrap());
        assert_eq!(answer["miss"], "nothing");
        assert!(answer["reading"].is_null());
        assert!(in_raw(&gray, "{\"edition\": \"none\"}").is_err());
    }

    #[test]
    fn a_film_is_made_from_charts() {
        let colors = Edition::Current.linear();
        let warm = colors.map(|c| [(c[0] * 1.2).min(1.0), c[1], c[2] * 0.8]);
        let chart = serde_json::json!({
            "camera": colors.to_vec(), "picture": warm.to_vec(), "used": vec![true; 24],
        });
        let charts = serde_json::json!({ "charts": [chart] }).to_string();
        let fitted = read(&fit(&charts).unwrap().unwrap());
        assert_eq!(fitted["color"], true);
        assert!(fitted["average"].as_f64() < fitted["before"].as_f64());
        assert_eq!(fitted["shown"][0].as_array().unwrap().len(), 24);
        assert!(fit("{\"charts\": []}").unwrap().is_none());
        assert!(fit("[]").is_err());
    }
}
