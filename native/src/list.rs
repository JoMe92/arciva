//! The lists of photos in a project and in the library as JSON.
//!
//! Both can have thousands of photos. Building an object for each of them and looking
//! into their folders one after the other takes a second in Python.

use crate::folders;
use rayon::prelude::*;
use serde::Serialize;
use serde_json::value::RawValue;
use std::collections::HashMap;
use std::ffi::OsString;
use std::path::PathBuf;

/// Few enough that all cores finish at the same time.
const ROWS_PER_PART: usize = 32;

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
    /// 0 while a RAW photo is shown with the picture of the camera.
    #[pyo3(item(23))]
    developed: Option<u8>,
    #[pyo3(item(24))]
    source: Option<String>,
    #[pyo3(item(25))]
    kind: Option<String>,
    #[pyo3(item(26))]
    placeholder: Option<String>,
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
    /// Marks the images of RAW photos that are not developed yet.
    camera_mark: String,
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
    turn: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    source: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    kind: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    placeholder: Option<&'a str>,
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
    /// The names of the files in the folders of a photo, one list for each root.
    fn files(&self, sha256: &str) -> Vec<folders::Names> {
        self.roots
            .iter()
            .map(|root| folders::names(root.join(sha256).into_os_string()))
            .collect()
    }

    /// The URLs of thumb, medium, grid and preview. They name the content, so browsers
    /// may cache it forever.
    fn urls(
        &self,
        id: &str,
        sha256: Option<&str>,
        turn: u8,
        developed: Option<u8>,
    ) -> [Option<String>; 4] {
        let Some(sha256) = sha256.filter(|sha256| !sha256.is_empty()) else {
            return Default::default();
        };
        let files = self.files(sha256);
        let version = sha256.get(..16).unwrap_or(sha256);
        let mark = match developed {
            Some(0) => self.camera_mark.as_str(),
            _ => "",
        };
        let url = |path: &str, variant: &str| {
            let name = if turn == 0 || variant == self.raw_preview {
                format!("{variant}{mark}")
            } else {
                format!("{variant}{mark}.r{turn}")
            };
            let is_it = |file: &OsString| {
                let file = file.as_encoded_bytes();
                file.strip_suffix(b".jpg") == Some(name.as_bytes())
            };
            // A handful, so looking at each is faster than building a set.
            files
                .iter()
                .flat_map(|names| names.iter())
                .any(is_it)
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
    let [thumb_url, medium_url, grid_url, preview_url] = images.urls(
        &id,
        row.sha256.as_deref(),
        row.turn.unwrap_or(0),
        row.developed,
    );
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
        turn: row.turn.unwrap_or(0),
        source: row.source.as_deref(),
        kind: row.kind.as_deref(),
        placeholder: row.placeholder.as_deref(),
        id,
    }
}

/// A JSON array with one entry per row. All cores write a part of it.
fn json_of<'a, R: Sync, T: Serialize>(
    rows: &'a [R],
    entry: impl Fn(&'a R) -> T + Sync,
) -> Result<Vec<u8>, String> {
    let parts = rows
        .par_chunks(ROWS_PER_PART)
        .map(|rows| {
            let mut json = Vec::new();
            for row in rows {
                json.push(b',');
                serde_json::to_writer(&mut json, &entry(row)).map_err(|e| e.to_string())?;
            }
            Ok(json)
        })
        .collect::<Result<Vec<_>, String>>()?;
    let mut json = parts.concat();
    // The first entry has no comma before it.
    match json.first_mut() {
        Some(first) => *first = b'[',
        None => json.push(b'['),
    }
    json.push(b']');
    Ok(json)
}

pub fn to_json(rows: &[Row], images: &Images) -> Result<Vec<u8>, String> {
    json_of(rows, |row| photo(row, images))
}

/// One photo of the library. The order is that of `_HUB_COLUMNS` in
/// `services/library.py`.
#[derive(pyo3::FromPyObject)]
pub struct LibraryRow {
    #[pyo3(item(0))]
    id: String,
    #[pyo3(item(1))]
    sha256: Option<String>,
    #[pyo3(item(2))]
    original_filename: Option<String>,
    #[pyo3(item(3))]
    format: Option<String>,
    #[pyo3(item(4))]
    width: Option<u32>,
    #[pyo3(item(5))]
    height: Option<u32>,
    #[pyo3(item(6))]
    created_at: String,
    #[pyo3(item(7))]
    taken_at: Option<String>,
    #[pyo3(item(8))]
    turn: Option<u8>,
    #[pyo3(item(9))]
    developed: Option<u8>,
    #[pyo3(item(10))]
    ai_rating: Option<i64>,
    #[pyo3(item(11))]
    ai_pick: Option<u8>,
    #[pyo3(item(12))]
    exported: Option<u8>,
    #[pyo3(item(13))]
    broken: Option<u8>,
    #[pyo3(item(14))]
    source: Option<String>,
    #[pyo3(item(15))]
    kind: Option<String>,
    #[pyo3(item(16))]
    placeholder: Option<String>,
    #[pyo3(item(17))]
    ai_discard: Option<u8>,
}

/// A photo in a project. The order is that of `_LINK_COLUMNS` in `services/library.py`.
#[derive(pyo3::FromPyObject)]
pub struct LinkRow {
    #[pyo3(item(0))]
    asset_id: String,
    #[pyo3(item(1))]
    link_id: String,
    #[pyo3(item(2))]
    project_id: String,
    #[pyo3(item(3))]
    title: String,
    #[pyo3(item(4))]
    linked_at: String,
    #[pyo3(item(5))]
    pair_id: Option<String>,
    #[pyo3(item(6))]
    state_id: Option<String>,
    #[pyo3(item(7))]
    rating: Option<i64>,
    #[pyo3(item(8))]
    color_label: Option<String>,
    #[pyo3(item(9))]
    picked: Option<u8>,
    #[pyo3(item(10))]
    rejected: Option<u8>,
    #[pyo3(item(11))]
    edits: Option<String>,
    #[pyo3(item(12))]
    source_project_id: Option<String>,
    #[pyo3(item(13))]
    state_created_at: Option<String>,
    #[pyo3(item(14))]
    state_updated_at: Option<String>,
}

#[derive(Serialize)]
struct State<'a> {
    id: String,
    link_id: String,
    project_id: String,
    rating: i64,
    color_label: String,
    picked: bool,
    rejected: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    edits: Option<&'a RawValue>,
    #[serde(skip_serializing_if = "Option::is_none")]
    source_project_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    created_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    updated_at: Option<String>,
}

#[derive(Serialize)]
struct ProjectRef<'a> {
    project_id: String,
    title: &'a str,
    linked_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    metadata_state: Option<State<'a>>,
}

#[derive(Serialize)]
struct LibraryPhoto<'a> {
    asset_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    original_filename: Option<&'a str>,
    #[serde(rename = "type")]
    kind: &'static str,
    exported: bool,
    broken: bool,
    width: Option<u32>,
    height: Option<u32>,
    created_at: String,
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
    is_paired: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pair_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ai_rating: Option<i64>,
    ai_pick: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    ai_discard: bool,
    rating: i64,
    label: String,
    projects: Vec<ProjectRef<'a>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    source: Option<&'a str>,
    #[serde(rename = "kind", skip_serializing_if = "Option::is_none")]
    phone_kind: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    placeholder: Option<&'a str>,
}

fn project_ref(link: &LinkRow) -> ProjectRef<'_> {
    let state = link.state_id.as_deref().map(|id| State {
        id: uuid(id),
        link_id: uuid(&link.link_id),
        project_id: uuid(&link.project_id),
        rating: link.rating.unwrap_or(0),
        color_label: title_case(link.color_label.as_deref().unwrap_or("none")),
        picked: link.picked == Some(1),
        rejected: link.rejected == Some(1),
        edits: link.edits.as_deref().and_then(edits).map(|e| e.edits),
        source_project_id: link.source_project_id.as_deref().map(uuid),
        created_at: link.state_created_at.as_deref().map(utc),
        updated_at: link.state_updated_at.as_deref().map(utc),
    });
    ProjectRef {
        project_id: uuid(&link.project_id),
        title: &link.title,
        linked_at: utc(&link.linked_at),
        metadata_state: state,
    }
}

/// As in `VIDEO_FORMATS` of `constants.py`.
const VIDEO_FORMATS: [&str; 12] = [
    "3GP", "AVI", "M2TS", "M4V", "MKV", "MOV", "MP4", "MPEG", "MPG", "MTS", "WEBM", "WMV",
];

fn kind(format: &str) -> &'static str {
    let is = |other: &&str| format.eq_ignore_ascii_case(other);
    if is(&"RAW") {
        "RAW"
    } else if VIDEO_FORMATS.iter().any(is) {
        "VIDEO"
    } else {
        // Every other format is shown as JPEG.
        "JPEG"
    }
}

/// `links` are the projects of the photo.
fn library_photo<'a>(
    row: &'a LibraryRow,
    links: &[&'a LinkRow],
    images: &Images,
    within: Option<&str>,
    pairs: Option<&HashMap<String, String>>,
) -> LibraryPhoto<'a> {
    let id = uuid(&row.id);
    let [thumb_url, medium_url, grid_url, preview_url] = images.urls(
        &id,
        row.sha256.as_deref(),
        row.turn.unwrap_or(0),
        row.developed,
    );
    // Both photos of a pair must agree if they are paired in two projects.
    let in_project = links
        .iter()
        .filter(|link| within.is_none_or(|project| project == link.project_id))
        .filter_map(|link| link.pair_id.as_deref())
        .min();
    let pair_id = pairs.and_then(|known| in_project.or(known.get(&row.id).map(String::as_str)));
    let projects: Vec<_> = links.iter().map(|link| project_ref(link)).collect();
    let state = projects.first().and_then(|p| p.metadata_state.as_ref());
    LibraryPhoto {
        asset_id: id,
        original_filename: row.original_filename.as_deref(),
        kind: kind(row.format.as_deref().unwrap_or_default()),
        exported: row.exported == Some(1),
        broken: row.broken == Some(1),
        width: row.width,
        height: row.height,
        created_at: utc(&row.created_at),
        taken_at: row.taken_at.as_deref().map(utc),
        thumb_url,
        medium_url,
        grid_url,
        preview_url,
        is_paired: pair_id.is_some(),
        pair_id: pair_id.map(uuid),
        ai_rating: row.ai_rating,
        ai_pick: row.ai_pick == Some(1),
        ai_discard: row.ai_discard == Some(1),
        rating: state.map_or(0, |state| state.rating),
        label: state.map_or_else(|| "None".into(), |state| state.color_label.clone()),
        projects,
        source: row.source.as_deref(),
        phone_kind: row.kind.as_deref(),
        placeholder: row.placeholder.as_deref(),
    }
}

/// The photos of a page. `links` has their projects, the one that counts most first.
/// Only pairs of the project `within` count, if it is given. `pairs` has those that no
/// project knows, or is `None` if pairs are not stacked.
pub fn library_json(
    rows: &[LibraryRow],
    links: &[LinkRow],
    images: &Images,
    within: Option<&str>,
    pairs: Option<&HashMap<String, String>>,
) -> Result<Vec<u8>, String> {
    let mut by_photo: HashMap<&str, Vec<&LinkRow>> = HashMap::new();
    for link in links {
        by_photo.entry(&link.asset_id).or_default().push(link);
    }
    json_of(rows, |row| {
        let links = by_photo.get(row.id.as_str());
        library_photo(row, links.map_or(&[], Vec::as_slice), images, within, pairs)
    })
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
    fn parts_become_one_array() {
        for count in [0, 1, ROWS_PER_PART, 2 * ROWS_PER_PART + 1] {
            let rows: Vec<usize> = (0..count).collect();
            let json = json_of(&rows, |row| row).unwrap();
            assert_eq!(json, serde_json::to_vec(&rows).unwrap());
        }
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
    fn formats_have_one_of_three_kinds() {
        assert_eq!(
            ["raw", "MP4", "HEIC", ""].map(kind),
            ["RAW", "VIDEO", "JPEG", "JPEG"]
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
