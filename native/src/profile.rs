//! Camera profiles: how the linear colors of a RAW file become a picture.
//!
//! The base profiles are in `profiles.json`, which `tools/camera_profiles/build.py`
//! writes. Some Fujifilm simulations also use the tables in `fuji.bin`. Users
//! can bring values of their own, and calibrations of their cameras.

use crate::fuji;
use color_profiles::calibrate;
use color_profiles::color::{decode, encode};
use color_profiles::profile::{Grid, Look};
use color_profiles::table::Table;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

/// Grids take 2 MB each, and a user compares a handful.
const MAX_GRIDS: usize = 24;

/// The stops for photos without a picture of the camera to compare with. Cameras leave
/// about this much room for highlights.
pub const USUAL_EXPOSURE: f32 = 1.0;

/// Shown if no profile was chosen, or one that does not exist.
pub const STANDARD: &str = "arciva-standard";

type Color = [f32; 3];

/// Where the values of a profile come from.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Origin {
    /// From photos whose camera JPEG has this look.
    Measured,
    /// Based on descriptions or transferred from another camera's color chart.
    Approximated,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
    /// Of the cameras it is for, or empty for all.
    pub maker: String,
    pub description: String,
    pub origin: Origin,
    #[serde(flatten)]
    pub look: Look,
    #[serde(skip)]
    correction: Option<usize>,
}

/// All profiles, the one for every camera first.
pub fn all() -> &'static [Profile] {
    static PROFILES: OnceLock<Vec<Profile>> = OnceLock::new();
    PROFILES.get_or_init(|| {
        let originals: Vec<Profile> =
            serde_json::from_str(include_str!("profiles.json")).expect("profiles.json");
        let provia = originals
            .iter()
            .find(|p| p.id == PROVIA)
            .expect(PROVIA)
            .look
            .clone();
        let mut profiles = Vec::new();
        for original in originals {
            if let Some(index) = fuji::LOOKS.iter().position(|&id| id == original.id) {
                profiles.push(Profile {
                    id: format!("{}-v2", original.id),
                    origin: Origin::Approximated,
                    look: provia.clone(),
                    correction: Some(index),
                    ..original.clone()
                });
            }
            // A saved edit always refers to the version the user chose.
            profiles.push(original);
        }
        profiles
    })
}

fn find(id: Option<&str>) -> &'static Profile {
    let by_id = |id: &str| all().iter().find(|profile| profile.id == id);
    id.and_then(by_id)
        .or_else(|| by_id(STANDARD))
        .expect("the standard profile")
}

pub fn standard() -> &'static Look {
    &find(None).look
}

/// How to develop a photo: the id of a profile, or this as JSON.
#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct Development {
    profile: Option<String>,
    /// The values of a profile of the user. They count instead of `profile`.
    look: Option<Look>,
    /// Of the camera, for one or more lights.
    calibration: Vec<Light>,
    /// The color temperature of the light in the photo, to choose between them.
    kelvin: Option<f64>,
    /// Factors for red, green and blue that turn gray things gray.
    white: Option<[f64; 3]>,
}

#[derive(Debug, Deserialize)]
struct Light {
    kelvin: f64,
    matrix: [f64; 6],
}

const PROVIA: &str = "fujifilm-provia";
// Grid::axes maps sensor values to positions in Chroma Lab's 57³ grid.
const SIDE: usize = 57;
const END: f64 = (SIDE - 1) as f64;

enum Colors {
    Base(Grid),
    Corrected(Table),
}

impl Colors {
    fn at(&self, position: Color) -> Color {
        match self {
            Self::Base(grid) => grid.at(position),
            Self::Corrected(table) => table
                .at(position.map(|v| f64::from(v) / END))
                .map(|v| v as f32),
        }
    }
}

impl Development {
    fn read(text: Option<&str>) -> Result<Self, String> {
        let Some(json) = text.filter(|text| text.starts_with('{')) else {
            return Ok(Self {
                profile: text.map(str::to_owned),
                ..Self::default()
            });
        };
        let wanted: Self =
            serde_json::from_str(json).map_err(|e| format!("invalid profile: {e}"))?;
        let usable = |values: &[f64], most: f64| values.iter().all(|v| v.abs() <= most);
        let lights = &wanted.calibration;
        let valid = wanted.look.as_ref().is_none_or(Look::is_valid)
            && lights.iter().all(|l| usable(&l.matrix, 5.0))
            && wanted
                .white
                .is_none_or(|w| usable(&w, 50.0) && w.iter().all(|v| *v > 0.02));
        valid.then_some(wanted).ok_or("invalid profile".into())
    }

    fn matrix(&self) -> Option<[f64; 6]> {
        let lights: Vec<_> = self
            .calibration
            .iter()
            .map(|light| (light.kelvin, light.matrix))
            .collect();
        calibrate::mix(&lights, self.kelvin)
    }

    /// The colors for this photo. They are kept, as it takes a while to compute them.
    fn grid(&self, builtin: &Profile) -> Arc<Colors> {
        static GRIDS: OnceLock<Mutex<HashMap<String, Arc<Colors>>>> = OnceLock::new();
        let look = self.look.as_ref().unwrap_or(&builtin.look);
        let matrix = self.matrix();
        let key = match &self.look {
            Some(look) => format!("{look:?} {matrix:?}"),
            None => format!("{} {matrix:?}", builtin.id),
        };
        let grids = GRIDS.get_or_init(Default::default);
        if let Some(grid) = grids.lock().expect("no panics").get(&key) {
            return grid.clone();
        }
        // Not while others wait. In the worst case it is computed twice.
        let grid = Arc::new(match (builtin.correction, &self.look) {
            (Some(index), None) => {
                // Compose once, so even a full-size export costs one lookup per pixel.
                let base = self.grid(find(Some(PROVIA)));
                let correction = fuji::Correction::new(index);
                Colors::Corrected(Table::new(SIDE, |p| {
                    let rgb = base.at(p.map(|v| (v * END) as f32));
                    correction.apply(rgb).map(f64::from)
                }))
            }
            _ => Colors::Base(Grid::new(look, matrix)),
        });
        let mut grids = grids.lock().expect("no panics");
        if grids.len() >= MAX_GRIDS {
            grids.clear();
        }
        grids.insert(key, grid.clone());
        grid
    }
}

/// Encoded sRGB of linear 16-bit Rec.2020, in which `white` is the white of the sensor.
/// `exposure` are the stops that make the photo as bright as intended. `finish` turns
/// each color into the bytes of a pixel.
fn fill<const BYTES: usize>(
    shown: &mut [u8],
    pixels: &[u16],
    white: f32,
    exposure: f32,
    profile: Option<&str>,
    finish: impl Fn(Color) -> [u8; BYTES] + Sync,
) -> Result<(), String> {
    let wanted = Development::read(profile)?;
    let grid = wanted.grid(find(wanted.profile.as_deref()));
    let balance = wanted.white.unwrap_or([1.0; 3]);
    let axes = Grid::axes(white as f64, exposure as f64, balance);
    shown
        .par_chunks_mut(BYTES * 4096)
        .zip(pixels.par_chunks(3 * 4096))
        .for_each(|(shown, pixels)| {
            let shown = shown.as_chunks_mut::<BYTES>().0;
            for (shown, rgb) in shown.iter_mut().zip(pixels.as_chunks::<3>().0) {
                let position = std::array::from_fn(|c| axes[c][rgb[c] as usize]);
                *shown = finish(grid.at(position));
            }
        });
    Ok(())
}

fn bytes(color: Color) -> [u8; 3] {
    color.map(|v| (v * 255.0 + 0.5) as u8)
}

fn wide_bytes(color: Color) -> [u8; 6] {
    let [r, g, b] = color.map(|v| ((v * 65535.0 + 0.5) as u16).to_be_bytes());
    [r[0], r[1], g[0], g[1], b[0], b[1]]
}

/// A binary PPM file with 8 bits per color, or 16 if `deep`. See `fill`.
pub fn develop(
    pixels: &[u16],
    (width, height): (usize, usize),
    exposure: f32,
    profile: Option<&str>,
    deep: bool,
) -> Result<Vec<u8>, String> {
    let maximum = if deep { 65535 } else { 255 };
    let mut file = format!("P6 {width} {height} {maximum}\n").into_bytes();
    let start = file.len();
    file.resize(start + pixels.len() * if deep { 2 } else { 1 }, 0);
    let shown = &mut file[start..];
    if deep {
        fill(shown, pixels, 65535.0, exposure, profile, wide_bytes)?;
    } else {
        fill(shown, pixels, 65535.0, exposure, profile, bytes)?;
    }
    Ok(file)
}

/// The stops that make a photo as bright as the JPEG of its camera. Cameras expose RAW
/// files differently, and much darker to protect highlights.
///
/// `picture` is 8-bit sRGB of the same view, in any size.
pub fn matching_exposure(pixels: &[u16], white: f32, picture: &[u8]) -> f32 {
    const PARTS: usize = 9;
    let quantiles = |mut values: Vec<f64>| -> Option<[f64; PARTS]> {
        if values.len() < 100 {
            return None;
        }
        values.sort_unstable_by(f64::total_cmp);
        // From 30 % to 70 %, away from black borders and burnt out skies.
        Some(std::array::from_fn(|i| {
            values[values.len() * (30 + 5 * i) / 100]
        }))
    };
    let every = |count: usize| (count / 3 / 40_000).max(1);
    let linear = pixels
        .as_chunks::<3>()
        .0
        .iter()
        .step_by(every(pixels.len()));
    let linear = linear
        .map(|p| (0.2627 * p[0] as f64 + 0.678 * p[1] as f64 + 0.0593 * p[2] as f64) / white as f64)
        .collect();
    let seen = picture
        .as_chunks::<3>()
        .0
        .iter()
        .step_by(every(picture.len()));
    let seen = seen
        .map(|p| {
            let light = |v: u8| decode(v as f64 / 255.0);
            encode(0.2126 * light(p[0]) + 0.7152 * light(p[1]) + 0.0722 * light(p[2]))
        })
        .collect();
    let (Some(linear), Some(seen)) = (quantiles(linear), quantiles(seen)) else {
        return USUAL_EXPOSURE;
    };
    let standard = find(None).look.ready(None);
    let mut needed: Vec<f32> = linear
        .iter()
        .zip(seen)
        .filter(|(have, seen)| **have > 1e-5 && (0.04..0.96).contains(seen))
        .map(|(have, seen)| (standard.light_of(seen) / have).log2() as f32)
        .collect();
    if needed.is_empty() {
        return USUAL_EXPOSURE;
    }
    needed.sort_unstable_by(f32::total_cmp);
    needed[needed.len() / 2].clamp(-2.0, 5.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use color_profiles::color::{difference, lab, times, SRGB_TO_REC2020};
    use color_profiles::profile::GRAY;

    #[derive(Deserialize)]
    struct Case {
        id: String,
        shown: Vec<[f64; 3]>,
    }

    #[derive(Deserialize)]
    struct Cases {
        linear: Vec<[f64; 3]>,
        cases: Vec<Case>,
    }

    fn shown(pixels: &[u16], white: f32, exposure: f32, profile: Option<&str>) -> Vec<u8> {
        let mut shown = vec![0; pixels.len()];
        fill(&mut shown, pixels, white, exposure, profile, bytes).unwrap();
        shown
    }

    #[test]
    fn sixteen_bits_show_the_same() {
        let pixels: Vec<u16> = (0..3000u32).map(|i| (i * 7919 % 65536) as u16).collect();
        let small = develop(&pixels, (100, 10), 0.5, None, false).unwrap();
        let deep = develop(&pixels, (100, 10), 0.5, None, true).unwrap();
        assert!(small.starts_with(b"P6 100 10 255\n") && small.len() == 14 + 3000);
        assert!(deep.starts_with(b"P6 100 10 65535\n") && deep.len() == 16 + 6000);
        for (a, b) in small[14..].iter().zip(deep[16..].as_chunks::<2>().0) {
            let b = u16::from_be_bytes(*b) as f32 / 257.0;
            assert!((*a as f32 - b).abs() <= 0.51);
        }
    }

    #[test]
    fn profiles_show_what_they_were_measured_with() {
        let Cases { linear, cases } =
            serde_json::from_str(include_str!("profile_cases.json")).unwrap();
        let originals = all().iter().filter(|p| p.correction.is_none());
        assert_eq!(cases.len(), originals.clone().count());
        for (profile, case) in originals.zip(cases) {
            assert_eq!(profile.id, case.id);
            let ready = profile.look.ready(None);
            for (rgb, wanted) in linear.iter().zip(&case.shown) {
                // Colors beyond sRGB are handled differently on purpose.
                if wanted.iter().any(|v| !(0.002..0.998).contains(v)) {
                    continue;
                }
                let shown = ready.shown(*rgb);
                for (a, b) in shown.iter().zip(wanted) {
                    assert!((a - b).abs() < 0.002, "{}: {shown:?} {wanted:?}", case.id);
                }
            }
        }
    }

    #[test]
    fn the_grid_is_fine_enough() {
        // Those that are the hardest. A grid takes a while without optimization.
        for id in [STANDARD, "fujifilm-velvia", "fujifilm-sepia"] {
            let look = &find(Some(id)).look;
            let (ready, grid) = (look.ready(None), Grid::new(look, None));
            let axes = Grid::axes(65535.0, 5.0, [1.0; 3]);
            let seen = |c: [f64; 3]| lab(times(&SRGB_TO_REC2020, c.map(decode)));
            let mut differences: Vec<f64> = (0..4000u32)
                .map(|i| {
                    let part = |k: u32| (i.wrapping_mul(k) >> 7 & 1023) as f64 / 1023.0;
                    let light = part(2_654_435_761) * 8.0 - 5.0;
                    // Up to very saturated colors.
                    let rgb = [0.0, part(805_459_861) - 0.5, part(3_266_489_917) - 0.5]
                        .map(|other| GRAY * (light + other * 3.0 - 5.0).exp2())
                        .map(|v| (v * 65535.0).round().min(65535.0) as u16);
                    let position = std::array::from_fn(|c| axes[c][rgb[c] as usize]);
                    let exact = ready.shown(rgb.map(|v| v as f64 / 65535.0 * 32.0));
                    difference(seen(exact), seen(grid.at(position).map(f64::from)))
                })
                .collect();
            differences.sort_unstable_by(f64::total_cmp);
            // A difference of 1 can just be seen.
            let (usual, high) = (differences[2000], differences[3960]);
            assert!(usual < 0.3 && high < 2.0, "{id}: {usual} {high}");
        }
    }

    #[test]
    fn profiles_have_names_of_their_own() {
        let mut ids: Vec<_> = all().iter().map(|p| &p.id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), all().len());
        assert_eq!(all()[0].id, STANDARD);
    }

    #[test]
    fn brighter_light_is_never_shown_darker() {
        for profile in all() {
            let ready = profile.look.ready(None);
            let correction = profile.correction.map(fuji::Correction::new);
            let green: Vec<f64> = (0..=240)
                .map(|i| GRAY * (-9.0 + i as f64 * 0.06).exp2())
                .map(|light| ready.shown([light; 3]))
                .map(|rgb| match &correction {
                    Some(table) => f64::from(table.apply(rgb.map(|v| v as f32))[1]),
                    None => rgb[1],
                })
                .collect();
            let rises = green.windows(2).all(|pair| pair[0] <= pair[1] + 0.002);
            assert!(rises, "{}", profile.id);
            let (black, white) = (green[0], green[240]);
            assert!(
                black < 0.12 && white > 0.88,
                "{}: {black} {white}",
                profile.id
            );
        }
    }

    #[test]
    fn new_simulations_follow_provia_after_calibration() {
        let axes = Grid::axes(65535.0, 5.0, [1.0; 3]);
        assert_eq!(f64::from(axes[0][65535]), END);
        let development = Development::read(Some(
            r#"{"calibration":[{"kelvin":5200,"matrix":[0.15,0,0,0,0,0]}],"kelvin":5200}"#,
        ))
        .unwrap();
        let base = development.grid(find(Some(PROVIA)));
        for (index, id) in fuji::LOOKS.iter().enumerate() {
            let profile = find(Some(&format!("{id}-v2")));
            assert_eq!(profile.correction, Some(index));
            assert_eq!(profile.origin, Origin::Approximated);
            assert_eq!(find(Some(id)).correction, None);
            let grid = development.grid(profile);
            let correction = fuji::Correction::new(index);
            for position in [[0.0; 3], [26.0, 32.0, 33.0], [37.0, 34.0, 31.0], [56.0; 3]] {
                let expected = correction.apply(base.at(position));
                let actual = grid.at(position);
                for (a, b) in actual.iter().zip(expected) {
                    assert!((a - b).abs() < 0.00001, "{id}: {actual:?} {expected:?}");
                }
            }
        }
        assert_eq!(find(Some("fujifilm-classic-chrome-v2")).id, STANDARD);
    }

    #[test]
    fn unknown_profiles_are_the_standard() {
        let pixels = [4000, 9000, 2000, 30_000, 20_000, 10_000];
        assert_eq!(
            shown(&pixels, 60_000.0, 0.5, Some("no-such-look")),
            shown(&pixels, 60_000.0, 0.5, None)
        );
    }

    #[test]
    fn dark_raw_files_get_as_bright_as_the_picture() {
        let photo: Vec<u16> = (0..3000u32)
            .flat_map(|i| [(i * 7919 % 9000 + 300) as u16; 3])
            .collect();
        for stops in [0.0, 0.7, 2.5] {
            let picture = shown(&photo, 60_000.0, stops, None);
            let found = matching_exposure(&photo, 60_000.0, &picture);
            assert!((found - stops).abs() < 0.05, "{found} {stops}");
        }
        assert_eq!(
            matching_exposure(&photo, 60_000.0, &[0; 3000]),
            USUAL_EXPOSURE
        );
        assert_eq!(matching_exposure(&[], 1.0, &[]), USUAL_EXPOSURE);
    }

    #[test]
    fn users_bring_their_own_values() {
        let pixels = [4000, 9000, 2000, 30_000, 20_000, 10_000];
        let show = |profile: &str| shown(&pixels, 60_000.0, 0.5, Some(profile));
        let standard = shown(&pixels, 60_000.0, 0.5, None);
        let look = serde_json::to_string(&find(None).look).unwrap();
        assert_eq!(show(&format!("{{\"look\": {look}}}")), standard);
        assert_eq!(
            show(&format!(
                r#"{{"profile":"fujifilm-astia-v2","look":{look}}}"#
            )),
            standard
        );
        assert_eq!(show("{\"profile\": \"arciva-standard\"}"), standard);
        let light =
            |kelvin: u32, a: f64| format!("{{\"kelvin\": {kelvin}, \"matrix\": [{a},0,0,0,0,0]}}");
        let with = |kelvin: u32| {
            let lights = [light(2850, 0.4), light(6500, 0.0)].join(",");
            show(&format!(
                "{{\"calibration\": [{lights}], \"kelvin\": {kelvin}}}"
            ))
        };
        assert_eq!(with(7000), standard);
        assert_ne!(with(3000), standard);
        assert_ne!(show("{\"white\": [1.3, 1, 0.8]}"), standard);
    }

    #[test]
    fn unusable_values_are_refused() {
        for json in [
            "{",
            "{\"look\": {\"curve\": [1, 0]}}",
            "{\"white\": [0, 1, 1]}",
            "{\"calibration\": [{\"kelvin\": 5000, \"matrix\": [1e9, 0, 0, 0, 0, 0]}]}",
        ] {
            assert!(develop(&[0; 3], (1, 1), 0.0, Some(json), false).is_err());
        }
    }
}
