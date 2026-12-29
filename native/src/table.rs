//! Lookup tables: those that edits refer to, and making new ones.

use crate::{photo, profile};
use color_profiles::profile::Look;
use color_profiles::table::{Fault, Input, Table};
use quickfix_renderer::look::{LookAdjustments, LookSettings, Luts};
use quickfix_renderer::{operations, LayerAdjustments, QuickFixAdjustments};
use serde::Deserialize;
use std::path::PathBuf;

/// Colors per side of tables that are made from edits. 255 / 51 is a whole number, so
/// that 8 bits hold the colors that go in exactly.
const EDITS_SIDE: usize = 52;
/// Pixels per side of a HaldCLUT with 256 colors per side. No table that is read has more.
const LARGEST_HALD: u32 = 4096;

/// The part of the edits that belongs to this module. The server adds the files.
#[derive(Deserialize)]
struct Edits {
    lut: Option<Lut>,
    look: Option<LookOfEdits>,
}

#[derive(Deserialize)]
struct LookOfEdits {
    #[serde(default)]
    adjustments: TableOfLook,
}

#[derive(Deserialize, Default)]
struct TableOfLook {
    lut: Option<Lut>,
}

#[derive(Deserialize)]
struct Lut {
    file: Option<PathBuf>,
}

fn message(fault: Fault) -> String {
    match fault {
        Fault::Unknown => "unknown kind of file",
        Fault::Count => "wrong number of colors",
        Fault::Number => "unreadable numbers",
        Fault::TooLarge => "too many colors",
    }
    .into()
}

/// The tables in the edits of a photo: its own, and that of its look.
#[derive(Default)]
pub struct Tables {
    photo: Option<Table>,
    look: Option<Table>,
}

impl Tables {
    pub fn for_renderer(&self) -> Luts<'_> {
        fn borrowed(table: &Option<Table>) -> Option<(&[f32], u32)> {
            let table = table.as_ref()?;
            Some((table.colors().as_flattened(), table.size() as u32))
        }
        Luts {
            photo: borrowed(&self.photo),
            look: borrowed(&self.look),
        }
    }
}

fn from_file(lut: Option<Lut>) -> Result<Option<Table>, String> {
    let Some(file) = lut.and_then(|lut| lut.file) else {
        return Ok(None);
    };
    let bytes = std::fs::read(file).map_err(|e| format!("lookup table: {e}"))?;
    Table::from_bytes(&bytes).map(Some).map_err(message)
}

pub fn in_edits(adjustments: Option<&str>) -> Result<Tables, String> {
    let Some(adjustments) = adjustments else {
        return Ok(Tables::default());
    };
    let edits: Edits =
        serde_json::from_str(adjustments).map_err(|e| format!("invalid adjustments: {e}"))?;
    Ok(Tables {
        photo: from_file(edits.lut)?,
        look: from_file(edits.look.and_then(|look| look.adjustments.lut))?,
    })
}

/// From a file of the user.
pub fn read(file: &[u8]) -> Result<Vec<u8>, String> {
    let is_picture = image::guess_format(file).is_ok();
    let table = if is_picture {
        // Before it is decoded: a small file can contain a picture that fills the memory.
        let (width, height) = photo::dimensions(file)?;
        if width != height || width > LARGEST_HALD {
            return Err(message(Fault::Unknown));
        }
        let picture = photo::open(file, 0)?.image.into_rgb32f();
        let pixels = picture.pixels().map(|p| p.0).collect();
        Table::from_hald(width as usize, height as usize, pixels)
    } else {
        Table::from_text(&String::from_utf8_lossy(file))
    };
    Ok(table.map_err(message)?.bytes())
}

pub fn of_look(look: &str, input: &str, size: usize, stops: f64) -> Result<Vec<u8>, String> {
    let look: Look = serde_json::from_str(look).map_err(|e| format!("invalid profile: {e}"))?;
    let input = match input {
        "picture" => Input::Picture,
        "direct" => Input::Direct,
        "acescct" => Input::AcesCct,
        _ => return Err("unknown input".into()),
    };
    if !look.is_valid() || !(2..=65).contains(&size) || stops.is_nan() || stops.abs() > 12.0 {
        return Err("invalid profile".into());
    }
    Ok(Table::of_look(&look, input, profile::standard(), size, stops).bytes())
}

/// Without what depends on the surroundings of a pixel.
fn colors_only(all: LayerAdjustments) -> LayerAdjustments {
    LayerAdjustments {
        sharpen: None,
        texture: None,
        clarity: None,
        dehaze: None,
        ..all
    }
}

/// What the adjustments do to each color. Everything that depends on the place or on its
/// surroundings cannot be part of a table and is left out.
pub fn of_edits(adjustments: &str) -> Result<Vec<u8>, String> {
    let tables = in_edits(Some(adjustments))?;
    let all: QuickFixAdjustments =
        serde_json::from_str(adjustments).map_err(|e| format!("invalid adjustments: {e}"))?;
    let look = all.look.map(|look| LookSettings {
        strength: look.strength,
        adjustments: LookAdjustments {
            colors: colors_only(look.adjustments.colors),
            lut: look.adjustments.lut,
            ..Default::default()
        },
    });
    let colors = QuickFixAdjustments {
        look,
        exposure: all.exposure,
        color: all.color,
        curves: all.curves,
        levels: all.levels,
        hsl: all.hsl,
        point_colors: all.point_colors,
        black_white: all.black_white,
        color_grading: all.color_grading,
        split_toning: all.split_toning,
        lut: all.lut,
        ..Default::default()
    };
    let count = EDITS_SIDE * EDITS_SIDE;
    let step = 255 / (EDITS_SIDE - 1);
    let picture: Vec<u8> = (0..count * EDITS_SIDE)
        .flat_map(|i| {
            let place = [i % EDITS_SIDE, i / EDITS_SIDE % EDITS_SIDE, i / count];
            let [r, g, b] = place.map(|v| (v * step) as u8);
            [r, g, b, 255]
        })
        .collect();
    let (shown, _, _) = operations::final_render_with_images(
        &picture,
        count as u32,
        EDITS_SIDE as u32,
        &colors,
        tables.for_renderer(),
        &Default::default(),
    )?;
    let shown = shown.as_chunks::<4>().0.iter();
    let shown = shown.map(|c| [c[0], c[1], c[2]].map(|v| v as f32 / 255.0));
    let table = Table::from_colors(shown.collect()).map_err(message)?;
    Ok(table.bytes())
}

pub fn cube(table: &[u8], title: &str) -> Result<String, String> {
    Ok(Table::from_bytes(table).map_err(message)?.cube(title))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn edits_without_a_file_have_no_table() {
        for edits in [
            None,
            Some("{\"lut\": {\"intensity\": 1}}"),
            Some("{\"look\": {\"strength\": 1}}"),
            Some("{\"look\": null}"),
        ] {
            let tables = in_edits(edits).unwrap();
            assert!(tables.photo.is_none() && tables.look.is_none());
        }
        assert!(in_edits(Some("{\"lut\": {\"file\": \"/no/such\"}}")).is_err());
    }

    #[test]
    fn edits_become_a_table() {
        let nothing = Table::from_bytes(&of_edits("{}").unwrap()).unwrap();
        for (a, b) in nothing.at([0.3, 0.6, 0.9]).iter().zip([0.3, 0.6, 0.9]) {
            assert!((a - b).abs() < 1e-3);
        }
        // Only what treats all places alike.
        let place = serde_json::json!({
            "vignette": {"amount": -1.0, "midpoint": 0.5, "roundness": 0.0, "feather": 0.5},
            "crop": {"rotation": 20.0},
        });
        assert_eq!(of_edits(&place.to_string()).unwrap(), nothing.bytes());
        let look = serde_json::json!({"look": {"strength": 0.5, "adjustments": {
            "vignette": {"amount": -1.0, "midpoint": 0.5, "roundness": 0.0, "feather": 0.5},
            "grain": {"amount": 1.0, "size": "coarse"},
            "clarity": {"amount": 1.0},
        }}});
        assert_eq!(of_edits(&look.to_string()).unwrap(), nothing.bytes());
        let bright = of_edits("{\"exposure\": {\"exposure\": 0.5}}").unwrap();
        let bright = Table::from_bytes(&bright).unwrap().at([0.4; 3]);
        assert!(bright[1] > 0.45, "{bright:?}");
    }

    #[test]
    fn the_look_has_a_table_of_its_own() {
        let folder = std::env::temp_dir().join(format!("arciva-look-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let write = |name: &str, edits: &str| {
            let file = folder.join(name);
            std::fs::write(&file, of_edits(edits).unwrap()).unwrap();
            serde_json::json!({"intensity": 1.0, "file": file})
        };
        let bright = write("bright", "{\"exposure\": {\"exposure\": 0.5}}");
        let gray = write("gray", "{\"color\": {\"saturation\": -1.0}}");
        let look = |strength: f32| {
            let edits = serde_json::json!({
                "lut": gray, "look": {"strength": strength, "adjustments": {"lut": bright}},
            });
            Table::from_bytes(&of_edits(&edits.to_string()).unwrap())
                .unwrap()
                .at([0.2, 0.4, 0.6])
        };
        let (none, half, full) = (look(0.0), look(0.5), look(1.0));
        // Both work: all is gray, and the look makes it brighter.
        for color in [none, half, full] {
            assert!((color[0] - color[2]).abs() < 0.01, "{color:?}");
        }
        assert!(none[1] + 0.02 < half[1] && half[1] + 0.02 < full[1]);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn huge_pictures_are_refused_before_they_are_decoded() {
        // Only the header is right.
        let mut file = Vec::new();
        image::RgbImage::new(1, 1)
            .write_to(
                &mut std::io::Cursor::new(&mut file),
                image::ImageFormat::Bmp,
            )
            .unwrap();
        for side in [18, 22] {
            file[side..side + 4].copy_from_slice(&14_000i32.to_le_bytes());
        }
        assert_eq!(photo::dimensions(&file).unwrap(), (14_000, 14_000));
        assert_eq!(read(&file).unwrap_err(), "unknown kind of file");
    }

    #[test]
    fn files_are_read() {
        let look = serde_json::to_string(profile::standard()).unwrap();
        let table = of_look(&look, "direct", 9, 0.0).unwrap();
        let file = cube(&table, "Mine").unwrap();
        let again = read(file.as_bytes()).unwrap();
        assert_eq!(again.len(), table.len());
        assert_eq!(read(b"hello").unwrap_err(), "unknown kind of file");
        assert!(of_look(&look, "film", 9, 0.0).is_err());
        assert!(of_look(&look, "direct", 900, 0.0).is_err());
    }
}
