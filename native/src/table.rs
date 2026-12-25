//! Lookup tables: those that edits refer to, and making new ones.

use crate::{photo, profile};
use color_profiles::profile::Look;
use color_profiles::table::{Fault, Input, Table};
use quickfix_renderer::{operations, QuickFixAdjustments};
use serde::Deserialize;
use std::path::PathBuf;

/// Colors per side of tables that are made from edits. 255 / 51 is a whole number, so
/// that 8 bits hold the colors that go in exactly.
const EDITS_SIDE: usize = 52;
/// Pixels per side of a HaldCLUT with 256 colors per side. No table that is read has more.
const LARGEST_HALD: u32 = 4096;

/// The part of the edits that belongs to this module. The server adds the file.
#[derive(Deserialize)]
struct Edits {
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

/// The table in the edits of a photo.
pub fn in_edits(adjustments: Option<&str>) -> Result<Option<Table>, String> {
    let Some(adjustments) = adjustments else {
        return Ok(None);
    };
    let edits: Edits =
        serde_json::from_str(adjustments).map_err(|e| format!("invalid adjustments: {e}"))?;
    let Some(file) = edits.lut.and_then(|lut| lut.file) else {
        return Ok(None);
    };
    let bytes = std::fs::read(file).map_err(|e| format!("lookup table: {e}"))?;
    Table::from_bytes(&bytes).map(Some).map_err(message)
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

/// What the adjustments do to each color. Everything that depends on the place or on its
/// surroundings cannot be part of a table and is left out.
pub fn of_edits(adjustments: &str) -> Result<Vec<u8>, String> {
    let table = in_edits(Some(adjustments))?;
    let all: QuickFixAdjustments =
        serde_json::from_str(adjustments).map_err(|e| format!("invalid adjustments: {e}"))?;
    let colors = QuickFixAdjustments {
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
        table
            .as_ref()
            .map(|t| (t.colors().as_flattened(), t.size() as u32)),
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
        assert!(in_edits(None).unwrap().is_none());
        assert!(in_edits(Some("{\"lut\": {\"intensity\": 1}}"))
            .unwrap()
            .is_none());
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
        let bright = of_edits("{\"exposure\": {\"exposure\": 0.5}}").unwrap();
        let bright = Table::from_bytes(&bright).unwrap().at([0.4; 3]);
        assert!(bright[1] > 0.45, "{bright:?}");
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
