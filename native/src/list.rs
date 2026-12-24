//! The list of all photos of a project as JSON.
//!
//! A project can have thousands of photos. Building an object for each of them and
//! looking into their folders one after the other takes a second in Python.

use rayon::prelude::*;
use serde::Serialize;
use serde_json::value::RawValue;
use std::collections::HashSet;
use std::ffi::OsString;
use std::path::PathBuf;

/// One row of the database, with ids and times as SQLite stores them. The order is that
/// of `_RAW_COLUMNS` in `services/assets.py`.
#[derive(pyo3::FromPyObject)]
pub struct Row {
    #[pyo3(item(0))]
    id: String,
    #[pyo3(item(1))]
    sha256: Option<String>,
    #[pyo3(item(2))]
    status: String,
    #[pyo3(item(3))]
    taken_at: Option<String>,
    #[pyo3(item(4))]
    original_filename: Option<String>,
    #[pyo3(item(5))]
    metadata_warnings: Option<String>,
    #[pyo3(item(6))]
    created_at: Option<String>,
    #[pyo3(item(7))]
    width: Option<u32>,
    #[pyo3(item(8))]
    height: Option<u32>,
    #[pyo3(item(9))]
    turn: Option<u8>,
    #[pyo3(item(10))]
    is_preview: Option<u8>,
    #[pyo3(item(11))]
    preview_order: Option<i64>,
    #[pyo3(item(12))]
    pair_id: Option<String>,
    #[pyo3(item(13))]
    pair_basename: Option<String>,
    #[pyo3(item(14))]
    jpeg_asset_id: Option<String>,
    #[pyo3(item(15))]
    raw_asset_id: Option<String>,
    #[pyo3(item(16))]
    rating: Option<i64>,
    #[pyo3(item(17))]
    color_label: Option<String>,
    #[pyo3(item(18))]
    picked: Option<u8>,
    #[pyo3(item(19))]
    rejected: Option<u8>,
    #[pyo3(item(20))]
    edits: Option<String>,
    #[pyo3(item(21))]
    source_project_id: Option<String>,
    #[pyo3(item(22))]
    exported: Option<u8>,
}

/// Where the images of a photo are, and what they are called there and in URLs.
#[derive(pyo3::FromPyObject)]
pub struct Images {
    roots: Vec<PathBuf>,
    thumb: String,
    medium: String,
    grid: String,
    /// Best one first.
    previews: Vec<String>,
    /// Kept as it is, so it only fits photos that are not turned.
    raw_preview: String,
}

#[derive(Serialize)]
struct Edits<'a> {
    edits: &'a RawValue,
}

#[derive(Serialize)]
struct Photo<'a> {
    id: String,
    status: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    taken_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    thumb_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    medium_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    grid_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    preview_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    original_filename: Option<&'a str>,
    metadata_warnings: Vec<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    created_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    height: Option<u32>,
    is_preview: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    preview_order: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    basename: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pair_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pair_role: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    paired_asset_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    paired_asset_type: Option<&'static str>,
    stack_primary_asset_id: String,
    rating: i64,
    color_label: String,
    picked: bool,
    rejected: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    metadata_source_project_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    metadata_state: Option<Edits<'a>>,
    exported: bool,
}

/// SQLite keeps ids without dashes.
fn uuid(hex: &str) -> String {
    if hex.len() != 32 || !hex.is_ascii() {
        return hex.to_owned();
    }
    let part = |from, to| &hex[from..to];
    [
        part(0, 8),
        part(8, 12),
        part(12, 16),
        part(16, 20),
        part(20, 32),
    ]
    .join("-")
}

/// Times are in UTC, and browsers take them for local time unless told.
fn utc(time: &str) -> String {
    let time = time.strip_suffix(".000000").unwrap_or(time);
    format!("{}Z", time.replacen(' ', "T", 1))
}

/// The file name without folder and extension.
fn stem(name: &str) -> Option<&str> {
    let name = name.trim_end_matches('/');
    let name = name.rsplit('/').next().unwrap_or(name);
    let stem = match name.rfind('.') {
        Some(dot) if dot > 0 && dot + 1 < name.len() => &name[..dot],
        _ => name,
    };
    Some(stem.trim()).filter(|stem| !stem.is_empty())
}

/// `RED` is `Red` everywhere outside the database.
fn title_case(label: &str) -> String {
    let lower = label.to_lowercase();
    let mut letters = lower.chars();
    letters
        .next()
        .map(|first| first.to_uppercase().chain(letters).collect())
        .unwrap_or_default()
}

fn edits(json: &str) -> Option<Edits<'_>> {
    let edits: &RawValue = serde_json::from_str(json).ok()?;
    (!matches!(edits.get(), "null" | "{}")).then_some(Edits { edits })
}

impl Images {
    fn files(&self, sha256: &str) -> HashSet<OsString> {
        self.roots
            .iter()
            .filter_map(|root| std::fs::read_dir(root.join(sha256)).ok())
            .flatten()
            .filter_map(|entry| Some(entry.ok()?.file_name()))
            .collect()
    }

    /// The URLs of thumb, medium, grid and preview. They name the content, so browsers
    /// may cache it forever.
    fn urls(&self, id: &str, sha256: Option<&str>, turn: u8) -> [Option<String>; 4] {
        let Some(sha256) = sha256.filter(|sha256| !sha256.is_empty()) else {
            return Default::default();
        };
        let files = self.files(sha256);
        let version = sha256.get(..16).unwrap_or(sha256);
        let url = |path: &str, variant: &str| {
            let name = if turn == 0 || variant == self.raw_preview {
                variant.to_owned()
            } else {
                format!("{variant}.r{turn}")
            };
            files
                .contains(&OsString::from(format!("{name}.jpg")))
                .then(|| format!("/v1/assets/{id}/{path}?v={version}-{name}"))
        };
        let derivative = |variant: &str| url(&format!("derivatives/{variant}"), variant);
        let preview = self
            .previews
            .iter()
            .filter(|variant| turn == 0 || **variant != self.raw_preview)
            .find_map(|variant| url("preview", variant));
        [
            url("thumbs/256", &self.thumb),
            derivative(&self.medium),
            derivative(&self.grid),
            preview,
        ]
    }
}

fn photo<'a>(row: &'a Row, images: &Images) -> Photo<'a> {
    let id = uuid(&row.id);
    let [thumb_url, medium_url, grid_url, preview_url] =
        images.urls(&id, row.sha256.as_deref(), row.turn.unwrap_or(0));
    let own = Some(row.id.as_str());
    let (pair_role, paired_asset_id, paired_asset_type) = if row.pair_id.is_none() {
        (None, None, None)
    } else if own == row.jpeg_asset_id.as_deref() {
        (Some("JPEG"), row.raw_asset_id.as_deref(), Some("RAW"))
    } else if own == row.raw_asset_id.as_deref() {
        (Some("RAW"), row.jpeg_asset_id.as_deref(), Some("JPEG"))
    } else {
        (None, None, None)
    };
    Photo {
        status: &row.status,
        taken_at: row.taken_at.as_deref().map(utc),
        thumb_url,
        medium_url,
        grid_url,
        preview_url,
        original_filename: row.original_filename.as_deref(),
        metadata_warnings: row
            .metadata_warnings
            .iter()
            .flat_map(|text| text.split('\n'))
            .filter(|warning| !warning.is_empty())
            .collect(),
        created_at: row.created_at.as_deref().map(utc),
        width: row.width,
        height: row.height,
        is_preview: row.is_preview == Some(1),
        preview_order: row.preview_order,
        basename: match &row.pair_id {
            // The name of the pair begins with its folder.
            Some(_) => row
                .pair_basename
                .as_deref()
                .and_then(|name| name.rsplit('/').next()),
            None => row.original_filename.as_deref().and_then(stem),
        },
        pair_id: row.pair_id.as_deref().map(uuid),
        pair_role,
        paired_asset_id: paired_asset_id.map(uuid),
        paired_asset_type,
        stack_primary_asset_id: match (&row.pair_id, &row.raw_asset_id) {
            (Some(_), Some(raw)) => uuid(raw),
            _ => id.clone(),
        },
        rating: row.rating.unwrap_or(0),
        color_label: title_case(row.color_label.as_deref().unwrap_or("none")),
        picked: row.picked == Some(1),
        rejected: row.rejected == Some(1),
        metadata_source_project_id: row.source_project_id.as_deref().map(uuid),
        metadata_state: row.edits.as_deref().and_then(edits),
        exported: row.exported == Some(1),
        id,
    }
}

pub fn to_json(rows: &[Row], images: &Images) -> Result<Vec<u8>, String> {
    let photos: Vec<_> = rows.par_iter().map(|row| photo(row, images)).collect();
    serde_json::to_vec(&photos).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_names_lose_folder_and_extension() {
        assert_eq!(stem("a/IMG 1.final.JPG"), Some("IMG 1.final"));
        assert_eq!(stem(".jpg"), Some(".jpg"));
        assert_eq!(stem("name."), Some("name."));
        assert_eq!(stem(" .jpg"), None);
    }

    #[test]
    fn times_and_ids_are_complete() {
        assert_eq!(utc("2026-12-22 13:56:59.000000"), "2026-12-22T13:56:59Z");
        assert_eq!(utc("2026-12-22 13:56:59.5"), "2026-12-22T13:56:59.5Z");
        assert_eq!(
            uuid("a17b48c334d142a0bb607098711dd7f7"),
            "a17b48c3-34d1-42a0-bb60-7098711dd7f7"
        );
    }

    #[test]
    fn empty_or_broken_edits_are_left_out() {
        assert!(edits("null").is_none());
        assert!(edits("{}").is_none());
        assert!(edits("{\"a\": NaN}").is_none());
        assert!(edits("{\"a\": 1}").is_some());
    }
}
