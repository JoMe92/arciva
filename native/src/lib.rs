//! Native image pipeline for Arciva.
//!
//! Decoding, resizing and edits run here without holding the Python GIL, and so does
//! the list of all photos of a project.

mod auto;
mod export;
mod jpeg;
mod list;
mod photo;
mod similar;

use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;
use pyo3::types::PyBytes;
use std::path::PathBuf;

/// A photo given as a file path or as encoded bytes.
#[derive(FromPyObject)]
enum Source {
    #[pyo3(transparent)]
    Bytes(Vec<u8>),
    #[pyo3(transparent)]
    Path(PathBuf),
}

impl Source {
    fn read(self) -> Result<Vec<u8>, String> {
        match self {
            Source::Bytes(bytes) => Ok(bytes),
            Source::Path(path) => std::fs::read(&path).map_err(|e| e.to_string()),
        }
    }
}

/// `(jpeg, width, height)`
type PyDerivative = (Py<PyBytes>, u32, u32);

/// Decodes a photo once and returns `(width, height, fingerprint, derivatives)`.
///
/// There is one upright JPEG per entry in `sizes`, which limits its long edge.
/// Photos are never enlarged. `quarters` turns the photo clockwise; the fingerprint
/// stays that of the file.
#[pyfunction]
#[pyo3(signature = (source, sizes, quarters=0))]
fn process_photo(
    py: Python<'_>,
    source: Source,
    sizes: Vec<u32>,
    quarters: u8,
) -> PyResult<(u32, u32, String, Vec<PyDerivative>)> {
    let result = py
        .detach(|| photo::process(&source.read()?, &sizes, quarters))
        .map_err(PyValueError::new_err)?;
    let derivatives = result
        .derivatives
        .into_iter()
        .map(|d| (PyBytes::new(py, &d.jpeg).unbind(), d.width, d.height))
        .collect();
    Ok((result.width, result.height, result.fingerprint, derivatives))
}

/// Renders a photo with Quick Fix adjustments (JSON), writes it to `target` and
/// returns its `(width, height)`.
///
/// `format` is `JPEG`, `PNG` or `TIFF`; `quality` applies to JPEG. `long_edge`
/// limits the finished, cropped photo. The photo is turned clockwise by `quarters`
/// before the adjustments. PNG and TIFF keep more than 8 bits per color if the photo
/// is only turned.
#[pyfunction]
#[pyo3(signature = (source, target, format, quality=90, adjustments=None, long_edge=None, quarters=0))]
#[allow(clippy::too_many_arguments)]
fn export_photo(
    py: Python<'_>,
    source: Source,
    target: PathBuf,
    format: &str,
    quality: u8,
    adjustments: Option<String>,
    long_edge: Option<u32>,
    quarters: u8,
) -> PyResult<(u32, u32)> {
    let format = export::Format::parse(format, quality).map_err(PyValueError::new_err)?;
    py.detach(|| {
        let photo = photo::open(&source.read()?, quarters)?;
        let unchanged = adjustments.is_none() && long_edge.is_none();
        let deep = unchanged
            .then(|| export::encode_deep(&photo, format))
            .flatten();
        let (size, file) = if let Some(file) = deep {
            ((photo.image.width(), photo.image.height()), file)
        } else {
            let photo = photo::render(photo, adjustments.as_deref(), long_edge)?;
            ((photo.width, photo.height), export::encode(photo, format)?)
        };
        std::fs::write(&target, file).map_err(|e| e.to_string())?;
        Ok(size)
    })
    .map_err(|e: String| PyValueError::new_err(e))
}

/// A photo with Quick Fix adjustments (JSON) in full size, to cut parts from.
#[pyclass(frozen)]
struct FinishedPhoto(photo::Finished);

#[pymethods]
impl FinishedPhoto {
    #[new]
    #[pyo3(signature = (source, adjustments=None, quarters=0))]
    fn new(
        py: Python<'_>,
        source: Source,
        adjustments: Option<String>,
        quarters: u8,
    ) -> PyResult<Self> {
        py.detach(|| {
            let photo = photo::open(&source.read()?, quarters)?;
            photo::Finished::new(photo, adjustments.as_deref())
        })
        .map(Self)
        .map_err(|e: String| PyValueError::new_err(e))
    }

    /// `(width, height)`
    #[getter]
    fn size(&self) -> (u32, u32) {
        self.0.dimensions()
    }

    /// The part `(x, y, width, height)`, given as fractions of the photo, as a JPEG in
    /// which the whole photo would be `photo_width` wide.
    fn region(&self, py: Python<'_>, part: [f64; 4], photo_width: u32) -> PyResult<Py<PyBytes>> {
        let jpeg = py
            .detach(|| self.0.region(part, photo_width))
            .map_err(PyValueError::new_err)?;
        Ok(PyBytes::new(py, &jpeg).unbind())
    }
}

/// Adjustments (JSON) that suit the photo: `exposure`, `color` and `crop`. Whatever is
/// fine or cannot be judged is missing.
#[pyfunction]
fn suggest_adjustments(py: Python<'_>, source: Source) -> PyResult<String> {
    py.detach(|| {
        let suggestion = auto::suggest(&source.read()?)?;
        serde_json::to_string(&suggestion).map_err(|e| e.to_string())
    })
    .map_err(PyValueError::new_err)
}

/// The JSON of the photos in `rows`, with the URLs of the images that exist.
#[pyfunction]
fn photo_list(py: Python<'_>, rows: Vec<list::Row>, images: list::Images) -> PyResult<Py<PyBytes>> {
    let json = py
        .detach(|| list::to_json(&rows, &images))
        .map_err(PyValueError::new_err)?;
    Ok(PyBytes::new(py, &json).unbind())
}

/// Short descriptions of what image files show, for `similar_photos`. Files that cannot
/// be read have none.
#[pyfunction]
fn describe_photos(py: Python<'_>, paths: Vec<PathBuf>) -> Vec<Option<Py<PyBytes>>> {
    let looks = py.detach(|| similar::describe_files(&paths));
    let bytes = |look: Vec<u8>| PyBytes::new(py, &look).unbind();
    looks.into_iter().map(|look| look.map(bytes)).collect()
}

/// Groups of photos that show nearly the same, as positions in `photos`. A photo is its
/// description and the time it was taken in seconds, if known.
#[pyfunction]
fn similar_photos(
    py: Python<'_>,
    photos: Vec<(Vec<u8>, Option<f64>)>,
) -> PyResult<Vec<Vec<usize>>> {
    py.detach(|| similar::groups(&photos))
        .map_err(PyValueError::new_err)
}

#[pymodule]
fn arciva_imaging(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add_class::<FinishedPhoto>()?;
    module.add_function(wrap_pyfunction!(process_photo, module)?)?;
    module.add_function(wrap_pyfunction!(export_photo, module)?)?;
    module.add_function(wrap_pyfunction!(suggest_adjustments, module)?)?;
    module.add_function(wrap_pyfunction!(describe_photos, module)?)?;
    module.add_function(wrap_pyfunction!(similar_photos, module)?)?;
    module.add_function(wrap_pyfunction!(photo_list, module)?)
}
