//! Differences from PROVIA at evenly spaced points in encoded sRGB.
//! Derived from LightCraft's X-T4 measurements by tools/camera_profiles/lightcraft.py.
//! Copyright (c) 2026 ArtCraft Team and the LightCraft contributors. See LightCraft-LICENSE.txt.

/// In file order. Each table has red, green, blue axes, blue changing fastest.
pub const LOOKS: [&str; 7] = [
    "fujifilm-astia",
    "fujifilm-velvia",
    "fujifilm-pro-neg-hi",
    "fujifilm-pro-neg-std",
    "fujifilm-eterna",
    "fujifilm-classic-neg",
    "fujifilm-eterna-bleach-bypass",
];

const SIDE: usize = 17;
const NODES: usize = SIDE * SIDE * SIDE;
const DATA: &[u8; LOOKS.len() * NODES * 6] = include_bytes!("fuji.bin");

type Color = [f32; 3];

/// Decode once per grid. A difference may be negative even at the edge of sRGB.
pub struct Correction(Vec<Color>);

impl Correction {
    pub fn new(index: usize) -> Self {
        let bytes = DATA.as_chunks::<{ NODES * 6 }>().0[index].as_slice();
        let delta = bytes.as_chunks::<6>().0.iter().map(|node| {
            std::array::from_fn(|c| {
                i16::from_le_bytes([node[2 * c], node[2 * c + 1]]) as f32 / 32767.0
            })
        });
        Self(delta.collect())
    }

    /// Interpolate exactly as in the generator. Clamp only the corrected color.
    pub fn apply(&self, rgb: Color) -> Color {
        let pos = rgb.map(|v| v * (SIDE - 1) as f32);
        let [r, g, b] = pos.map(|v| (v as usize).min(SIDE - 2));
        let mix = |a: Color, b: Color, t: f32| std::array::from_fn(|c| a[c] + t * (b[c] - a[c]));
        let blue = |i, j| {
            let at: usize = (i * SIDE + j) * SIDE + b;
            mix(self.0[at], self.0[at + 1], pos[2] - b as f32)
        };
        let green = |i| mix(blue(i, g), blue(i, g + 1), pos[1] - g as f32);
        let delta = mix(green(r), green(r + 1), pos[0] - r as f32);
        std::array::from_fn(|c| (rgb[c] + delta[c]).clamp(0.0, 1.0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tables_match_the_generator_between_nodes() {
        // A non-neutral color with three different fractions catches axis swaps too.
        let expected = [
            [0.1163446, 0.5516297, 0.8294376],
            [0.2146305, 0.5387821, 0.8268186],
            [0.3025186, 0.5403986, 0.7430292],
            [0.3007518, 0.5505175, 0.7239283],
            [0.3102262, 0.5528965, 0.6923761],
            [0.3261224, 0.6033248, 0.7909072],
            [0.4314428, 0.574727, 0.6459739],
        ];
        for (index, wanted) in expected.iter().enumerate() {
            let table = Correction::new(index);
            assert_eq!(table.apply([0.0; 3]), [0.0; 3]);
            assert_eq!(table.apply([1.0; 3]), [1.0; 3]);
            let shown = table.apply([0.22, 0.55, 0.77]);
            for (have, want) in shown.iter().zip(wanted) {
                assert!((have - want).abs() < 0.00001, "{}: {shown:?}", LOOKS[index]);
            }
        }
    }
}
