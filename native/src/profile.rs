//! Camera profiles: how the linear colors of a RAW file become a picture.
//!
//! The profiles are in `profiles.json`, which `tools/camera_profiles/build.py` writes.
//! `model.py` there describes the steps; `apply` does the same. As that is too slow for
//! each pixel, a profile is computed once for a grid of colors.

use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

const GRAY: f32 = 0.18;
/// Of the tone curves, around middle gray.
const STOPS: [f32; 15] = [
    -9.0, -7.0, -5.5, -4.25, -3.25, -2.25, -1.5, -0.75, 0.0, 0.75, 1.5, 2.25, 3.0, 4.0, 5.5,
];
const TERMS: usize = 9;
/// Colors per side of the grid.
const SIDE: usize = 57;
/// Tables take 2 MB each, and a user compares a handful.
const MAX_TABLES: usize = 24;

/// The stops for photos without a picture of the camera to compare with. Cameras leave
/// about this much room for highlights.
pub const USUAL_EXPOSURE: f32 = 1.0;

/// Shown if no profile was chosen, or one that does not exist.
pub const STANDARD: &str = "arciva-standard";

type Color = [f32; 3];
type Matrix = [[f32; 3]; 3];

const REC2020_TO_SRGB: Matrix = [
    [1.660491, -0.587641, -0.072850],
    [-0.124550, 1.132_9, -0.008349],
    [-0.018151, -0.100579, 1.118_73],
];
const SRGB_TO_LMS: Matrix = [
    [0.412_221_46, 0.536_332_55, 0.051_445_995],
    [0.211_903_5, 0.680_699_5, 0.107_396_96],
    [0.088_302_46, 0.281_718_85, 0.629_978_7],
];
const LMS_TO_LAB: Matrix = [
    [0.210_454_26, 0.793_617_8, -0.004_072_047],
    [1.977_998_5, -2.428_592_2, 0.450_593_7],
    [0.025_904_037, 0.782_771_77, -0.808_675_77],
];
const LAB_TO_LMS: Matrix = [
    [1.0, 0.396_337_78, 0.215_803_76],
    [1.0, -0.105_561_346, -0.063_854_17],
    [1.0, -0.089_484_18, -1.291_485_5],
];
const LMS_TO_SRGB: Matrix = [
    [4.076_741_7, -3.307_711_6, 0.230_969_94],
    [-1.268_438, 2.609_757_4, -0.341_319_4],
    [-0.004_196_086_3, -0.703_418_6, 1.707_614_7],
];

/// Where the values of a profile come from.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Origin {
    /// From photos whose camera JPEG has this look.
    Measured,
    /// From what the maker says about the look, as there were no such photos.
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
    curve: [f32; STOPS.len()],
    /// Shares of the other two channels, so that gray stays gray.
    #[serde(default)]
    matrix: [f32; 6],
    /// Only for black and white.
    mix: Option<Color>,
    #[serde(default)]
    chroma: [f32; TERMS],
    #[serde(default)]
    chroma_tilt: [f32; TERMS],
    #[serde(default)]
    hue: [f32; TERMS],
    #[serde(default)]
    hue_tilt: [f32; TERMS],
    #[serde(default)]
    light: [f32; TERMS],
    #[serde(default)]
    toning: [f32; 6],
}

fn times(m: &Matrix, v: Color) -> Color {
    m.map(|row| row[0] * v[0] + row[1] * v[1] + row[2] * v[2])
}

fn dot(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b).map(|(a, b)| a * b).sum()
}

fn decode(v: f32) -> f32 {
    let v = v.max(0.0);
    if v <= 0.04045 {
        v / 12.92
    } else {
        ((v + 0.055) / 1.055).powf(2.4)
    }
}

fn encode(v: f32) -> f32 {
    let v = v.max(0.0);
    if v <= 0.003_130_8 {
        v * 12.92
    } else {
        1.055 * v.powf(1.0 / 2.4) - 0.055
    }
}

fn to_srgb(lab: Color) -> Color {
    times(&LMS_TO_SRGB, times(&LAB_TO_LMS, lab).map(|v| v * v * v))
}

/// 1, cos h, sin h, cos 2h, sin 2h, ...
fn waves(hue: f32) -> [f32; TERMS] {
    std::array::from_fn(|i| {
        let k = i.div_ceil(2) as f32;
        match i {
            0 => 1.0,
            _ if i % 2 == 1 => (k * hue).cos(),
            _ => (k * hue).sin(),
        }
    })
}

impl Profile {
    /// Slopes of a monotone cubic curve (Fritsch-Carlson, harmonic mean).
    fn slopes(&self) -> [f32; STOPS.len()] {
        let last = STOPS.len() - 1;
        let h: [f32; STOPS.len() - 1] = std::array::from_fn(|i| STOPS[i + 1] - STOPS[i]);
        let d: [f32; STOPS.len() - 1] =
            std::array::from_fn(|i| (self.curve[i + 1] - self.curve[i]) / h[i]);
        std::array::from_fn(|i| match i {
            0 => d[0],
            _ if i == last => d[last - 1],
            _ if d[i - 1] * d[i] <= 0.0 => 0.0,
            _ => {
                let (w1, w2) = (2.0 * h[i] + h[i - 1], h[i] + 2.0 * h[i - 1]);
                (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
            }
        })
    }

    fn tone(&self, slopes: &[f32; STOPS.len()], linear: f32) -> f32 {
        let last = STOPS.len() - 1;
        let s = (linear.max(1e-9) / GRAY).log2();
        let s = s.clamp(STOPS[0], STOPS[last]);
        let i = (1..last).take_while(|&i| STOPS[i] <= s).count();
        let h = STOPS[i + 1] - STOPS[i];
        let t = (s - STOPS[i]) / h;
        let u = 1.0 - t;
        (1.0 + 2.0 * t) * u * u * self.curve[i]
            + t * u * u * h * slopes[i]
            + t * t * (3.0 - 2.0 * t) * self.curve[i + 1]
            - t * t * u * h * slopes[i + 1]
    }

    /// OkLab of linear Rec.2020 in which middle gray is 0.18.
    fn apply(&self, slopes: &[f32; STOPS.len()], rgb: Color) -> Color {
        let mixed = match self.mix {
            Some(mix) => [dot(&mix, &rgb); 3],
            None => {
                let [a, b, c, d, e, f] = self.matrix;
                let rows = [
                    [1.0 - a - b, a, b],
                    [c, 1.0 - c - d, d],
                    [e, f, 1.0 - e - f],
                ];
                times(&rows, rgb).map(|v| v.max(0.0))
            }
        };
        let shown = mixed.map(|v| decode(self.tone(slopes, v)));
        let lms = times(&SRGB_TO_LMS, times(&REC2020_TO_SRGB, shown)).map(f32::cbrt);
        let [mut light, mut a, mut b] = times(&LMS_TO_LAB, lms);
        if self.mix.is_some() {
            (a, b) = (0.0, 0.0);
        } else {
            let (chroma, hue) = (a.hypot(b), b.atan2(a));
            let (w, tilt) = (waves(hue), 2.0 * light - 1.0);
            let change = dot(&w, &self.chroma) + tilt * dot(&w, &self.chroma_tilt);
            let hue = hue + dot(&w, &self.hue) + tilt * dot(&w, &self.hue_tilt);
            let chroma_shown = chroma * change.clamp(-3.0, 1.5).exp();
            light += chroma * dot(&w, &self.light);
            (a, b) = (chroma_shown * hue.cos(), chroma_shown * hue.sin());
        }
        // Shadows, middle and highlights; black and white stay clean.
        let t = light.clamp(0.0, 1.0);
        let u = 1.0 - t;
        let shares = [
            t * u * u * u * 9.4815,
            6.0 * t * t * u * u * 2.6667,
            t * t * t * u * 9.4815,
        ];
        a += dot(&shares, &self.toning[..3]);
        b += dot(&shares, &self.toning[3..]);
        [light, a, b]
    }

    /// Encoded sRGB. Colors that sRGB does not have get paler instead of changing
    /// their hue.
    fn shown(&self, slopes: &[f32; STOPS.len()], rgb: Color) -> Color {
        let [light, a, b] = self.apply(slopes, rgb);
        let light = light.clamp(0.0, 1.0);
        let at = |share: f32| to_srgb([light, a * share, b * share]);
        let fits = |c: &Color| c.iter().all(|v| (-0.0005..=1.0005).contains(v));
        let mut color = at(1.0);
        if !fits(&color) {
            let (mut low, mut high) = (0.0, 1.0);
            for _ in 0..12 {
                let middle = (low + high) / 2.0;
                if fits(&at(middle)) {
                    low = middle;
                } else {
                    high = middle;
                }
            }
            color = at(low);
        }
        color.map(|v| encode(v).clamp(0.0, 1.0))
    }
}

/// All profiles, the one for every camera first.
pub fn all() -> &'static [Profile] {
    static PROFILES: OnceLock<Vec<Profile>> = OnceLock::new();
    PROFILES
        .get_or_init(|| serde_json::from_str(include_str!("profiles.json")).expect("profiles.json"))
}

fn find(id: Option<&str>) -> &'static Profile {
    let by_id = |id: &str| all().iter().find(|profile| profile.id == id);
    id.and_then(by_id)
        .or_else(|| by_id(STANDARD))
        .expect("the standard profile")
}

/// A profile for a grid of colors, whose axes are stops of light.
struct Table(Vec<Color>);

impl Table {
    fn new(profile: &Profile) -> Self {
        let slopes = profile.slopes();
        let range = STOPS[STOPS.len() - 1] - STOPS[0];
        let level: Vec<f32> = (0..SIDE)
            .map(|i| match i {
                0 => 0.0,
                _ => GRAY * (STOPS[0] + range * i as f32 / (SIDE - 1) as f32).exp2(),
            })
            .collect();
        let color = |i: usize| {
            let rgb = [i / SIDE / SIDE, i / SIDE % SIDE, i % SIDE].map(|at| level[at]);
            profile.shown(&slopes, rgb)
        };
        Self((0..SIDE * SIDE * SIDE).into_par_iter().map(color).collect())
    }

    /// Between the four closest colors of the grid (tetrahedral), so gray stays gray.
    #[inline]
    fn at(&self, position: Color) -> Color {
        let cell = position.map(|v| (v as usize).min(SIDE - 2));
        let part: Color = std::array::from_fn(|i| position[i] - cell[i] as f32);
        let start = (cell[0] * SIDE + cell[1]) * SIDE + cell[2];
        const STEP: [usize; 3] = [SIDE * SIDE, SIDE, 1];
        let [r, g, b] = part;
        let [first, second, third] = if r >= g {
            if g >= b {
                [0, 1, 2]
            } else if r >= b {
                [0, 2, 1]
            } else {
                [2, 0, 1]
            }
        } else if b >= g {
            [2, 1, 0]
        } else if b >= r {
            [1, 2, 0]
        } else {
            [1, 0, 2]
        };
        let corners = [
            &self.0[start],
            &self.0[start + STEP[first]],
            &self.0[start + STEP[first] + STEP[second]],
            &self.0[start + STEP[0] + STEP[1] + STEP[2]],
        ];
        let weights = [
            1.0 - part[first],
            part[first] - part[second],
            part[second] - part[third],
            part[third],
        ];
        std::array::from_fn(|c| {
            corners[0][c] * weights[0]
                + corners[1][c] * weights[1]
                + corners[2][c] * weights[2]
                + corners[3][c] * weights[3]
        })
    }
}

fn table(profile: &'static Profile) -> Arc<Table> {
    static TABLES: OnceLock<Mutex<HashMap<&'static str, Arc<Table>>>> = OnceLock::new();
    let tables = TABLES.get_or_init(Default::default);
    if let Some(table) = tables.lock().expect("no panics").get(profile.id.as_str()) {
        return table.clone();
    }
    // Not while others wait. In the worst case it is computed twice.
    let table = Arc::new(Table::new(profile));
    let mut tables = tables.lock().expect("no panics");
    if tables.len() >= MAX_TABLES {
        tables.clear();
    }
    tables.insert(&profile.id, table.clone());
    table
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
) {
    let table = table(find(profile));
    let range = STOPS[STOPS.len() - 1] - STOPS[0];
    let scale = exposure.exp2() / white / GRAY;
    let position: Vec<f32> = (0..=u16::MAX)
        .map(|v| {
            let stops = (v as f32 * scale).max(1e-9).log2();
            ((stops - STOPS[0]) / range).clamp(0.0, 1.0) * (SIDE - 1) as f32
        })
        .collect();
    shown
        .par_chunks_mut(BYTES * 4096)
        .zip(pixels.par_chunks(3 * 4096))
        .for_each(|(shown, pixels)| {
            let shown = shown.as_chunks_mut::<BYTES>().0;
            for (shown, rgb) in shown.iter_mut().zip(pixels.as_chunks::<3>().0) {
                *shown = finish(table.at(rgb.map(|v| position[v as usize])));
            }
        });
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
) -> Vec<u8> {
    let maximum = if deep { 65535 } else { 255 };
    let mut file = format!("P6 {width} {height} {maximum}\n").into_bytes();
    let start = file.len();
    file.resize(start + pixels.len() * if deep { 2 } else { 1 }, 0);
    let shown = &mut file[start..];
    if deep {
        fill(shown, pixels, 65535.0, exposure, profile, wide_bytes);
    } else {
        fill(shown, pixels, 65535.0, exposure, profile, bytes);
    }
    file
}

/// The stops that make a photo as bright as the JPEG of its camera. Cameras expose RAW
/// files differently, and much darker to protect highlights.
///
/// `picture` is 8-bit sRGB of the same view, in any size.
pub fn matching_exposure(pixels: &[u16], white: f32, picture: &[u8]) -> f32 {
    const PARTS: usize = 9;
    let quantiles = |mut values: Vec<f32>| -> Option<[f32; PARTS]> {
        if values.len() < 100 {
            return None;
        }
        values.sort_unstable_by(f32::total_cmp);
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
        .map(|p| (0.2627 * p[0] as f32 + 0.678 * p[1] as f32 + 0.0593 * p[2] as f32) / white)
        .collect();
    let seen = picture
        .as_chunks::<3>()
        .0
        .iter()
        .step_by(every(picture.len()));
    let seen = seen
        .map(|p| {
            let light = |v: u8| decode(v as f32 / 255.0);
            encode(0.2126 * light(p[0]) + 0.7152 * light(p[1]) + 0.0722 * light(p[2]))
        })
        .collect();
    let (Some(linear), Some(seen)) = (quantiles(linear), quantiles(seen)) else {
        return USUAL_EXPOSURE;
    };
    let standard = find(None);
    let slopes = standard.slopes();
    let mut needed: Vec<f32> = linear
        .iter()
        .zip(seen)
        .filter(|(have, seen)| **have > 1e-5 && (0.04..0.96).contains(seen))
        .map(|(have, seen)| {
            // The curve always rises, so halving finds the light it shows like this.
            let (mut low, mut high) = (STOPS[0], STOPS[STOPS.len() - 1]);
            for _ in 0..16 {
                let middle = (low + high) / 2.0;
                if standard.tone(&slopes, GRAY * middle.exp2()) < seen {
                    low = middle;
                } else {
                    high = middle;
                }
            }
            low - (have / GRAY).log2()
        })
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

    #[derive(Deserialize)]
    struct Case {
        id: String,
        shown: Vec<Color>,
    }

    #[derive(Deserialize)]
    struct Cases {
        linear: Vec<Color>,
        cases: Vec<Case>,
    }

    fn shown(pixels: &[u16], white: f32, exposure: f32, profile: Option<&str>) -> Vec<u8> {
        let mut shown = vec![0; pixels.len()];
        fill(&mut shown, pixels, white, exposure, profile, bytes);
        shown
    }

    #[test]
    fn sixteen_bits_show_the_same() {
        let pixels: Vec<u16> = (0..3000u32).map(|i| (i * 7919 % 65536) as u16).collect();
        let small = develop(&pixels, (100, 10), 0.5, None, false);
        let deep = develop(&pixels, (100, 10), 0.5, None, true);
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
        assert_eq!(cases.len(), all().len());
        for (profile, case) in all().iter().zip(cases) {
            assert_eq!(profile.id, case.id);
            let slopes = profile.slopes();
            for (rgb, wanted) in linear.iter().zip(&case.shown) {
                // Colors beyond sRGB are handled differently on purpose.
                if wanted.iter().any(|v| !(0.002..0.998).contains(v)) {
                    continue;
                }
                let shown = profile.shown(&slopes, *rgb);
                for (a, b) in shown.iter().zip(wanted) {
                    assert!((a - b).abs() < 0.002, "{}: {shown:?} {wanted:?}", case.id);
                }
            }
        }
    }

    #[test]
    fn colors_survive_the_way_to_oklab_and_back() {
        for rgb in [[0.8, 0.1, 0.05], [0.1, 0.6, 0.2], [0.05, 0.1, 0.9]] {
            let lab = times(&LMS_TO_LAB, times(&SRGB_TO_LMS, rgb).map(f32::cbrt));
            for (a, b) in to_srgb(lab).iter().zip(rgb) {
                assert!((a - b).abs() < 1e-3, "{rgb:?}");
            }
        }
    }

    #[test]
    fn the_grid_is_fine_enough() {
        // Those that are the hardest. A table takes a while without optimization.
        for id in [STANDARD, "fujifilm-velvia", "fujifilm-sepia"] {
            let profile = find(Some(id));
            let slopes = profile.slopes();
            let table = Table::new(profile);
            let lab = |color: Color| {
                let lms = times(&SRGB_TO_LMS, color.map(decode)).map(f32::cbrt);
                times(&LMS_TO_LAB, lms)
            };
            let mut differences: Vec<f32> = (0..4000u32)
                .map(|i| {
                    let part = |k: u32| (i.wrapping_mul(k) >> 7 & 1023) as f32 / 1023.0;
                    let light = part(2_654_435_761) * 8.0 - 5.0;
                    // Up to very saturated colors.
                    let stops = [0.0, part(805_459_861) - 0.5, part(3_266_489_917) - 0.5]
                        .map(|other| light + other * 3.0);
                    let range = STOPS[STOPS.len() - 1] - STOPS[0];
                    let position = stops.map(|v| (v - STOPS[0]) / range * (SIDE - 1) as f32);
                    let exact = lab(profile.shown(&slopes, stops.map(|v| GRAY * v.exp2())));
                    let shown = lab(table.at(position));
                    let squares = exact.iter().zip(shown).map(|(a, b)| (a - b).powi(2));
                    100.0 * squares.sum::<f32>().sqrt()
                })
                .collect();
            differences.sort_unstable_by(f32::total_cmp);
            // A difference of 1 can just be seen.
            let (usual, high) = (differences[2000], differences[3960]);
            assert!(usual < 0.2 && high < 1.5, "{id}: {usual} {high}");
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
            let slopes = profile.slopes();
            let green: Vec<f32> = (0..=240)
                .map(|i| GRAY * (-9.0 + i as f32 * 0.06).exp2())
                .map(|light| profile.shown(&slopes, [light; 3])[1])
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
}
