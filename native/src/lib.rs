//! Native image pipeline for Arciva.
//!
//! Decoding, resizing and edits run here without holding the Python GIL.

mod photo;

use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;
use pyo3::types::PyBytes;
use std::path::PathBuf;

/// Pixel mode (`RGB` or `RGBA`), pixels, width, height and ICC profile.
type RenderedPhoto = (&'static str, Py<PyBytes>, u32, u32, Option<Py<PyBytes>>);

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
/// Photos are never enlarged.
#[pyfunction]
fn process_photo(
    py: Python<'_>,
    source: Source,
    sizes: Vec<u32>,
) -> PyResult<(u32, u32, String, Vec<PyDerivative>)> {
    let result = py
        .detach(|| photo::process(&source.read()?, &sizes))
        .map_err(PyValueError::new_err)?;
    let derivatives = result
        .derivatives
        .into_iter()
        .map(|d| (PyBytes::new(py, &d.jpeg).unbind(), d.width, d.height))
        .collect();
    Ok((result.width, result.height, result.fingerprint, derivatives))
}

/// Renders a photo with Quick Fix adjustments (JSON) and returns
/// `(mode, pixels, width, height, icc_profile)`.
///
/// The mode is `RGBA` if the source has transparency and `RGB` otherwise.
/// `long_edge` limits the finished, cropped photo.
#[pyfunction]
#[pyo3(signature = (source, adjustments=None, long_edge=None))]
fn render_photo(
    py: Python<'_>,
    source: Source,
    adjustments: Option<String>,
    long_edge: Option<u32>,
) -> PyResult<RenderedPhoto> {
    let result = py
        .detach(|| photo::render(&source.read()?, adjustments.as_deref(), long_edge))
        .map_err(PyValueError::new_err)?;
    Ok((
        if result.has_alpha { "RGBA" } else { "RGB" },
        PyBytes::new(py, &result.pixels).unbind(),
        result.width,
        result.height,
        result.icc.map(|icc| PyBytes::new(py, &icc).unbind()),
    ))
}

#[pymodule]
fn arciva_imaging(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add_function(wrap_pyfunction!(process_photo, module)?)?;
    module.add_function(wrap_pyfunction!(render_photo, module)?)
}
