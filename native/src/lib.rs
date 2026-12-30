//! Native image pipeline for Arciva.
//!
//! Decoding, resizing and edits run here without holding the Python GIL, and so does
//! the lists of the photos in a project and in the library.

mod align;
mod auto;
mod background;
mod blend;
mod chart;
mod export;
mod film;
mod finish;
mod folders;
mod fuji;
mod jpeg;
mod lens;
mod list;
mod merge;
mod photo;
mod profile;
mod raw;
mod similar;
mod table;
mod turn;

use pyo3::buffer::PyBuffer;
use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;
use pyo3::types::PyBytes;
use std::collections::HashMap;
use std::io::{BufReader, Cursor};
use std::panic::{catch_unwind, AssertUnwindSafe};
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

/// Works without the GIL, and turns a panic into an error like any other.
///
/// In Python a panic is no `Exception`, so it would end the worker instead of failing for
/// the one photo. Whatever the work had in memory is gone by then.
fn guarded<T, E>(py: Python<'_>, work: impl FnOnce() -> Result<T, E> + Send) -> Result<T, E>
where
    T: Send,
    E: From<String> + Send,
{
    py.detach(|| {
        catch_unwind(AssertUnwindSafe(work))
            .unwrap_or_else(|_| Err(E::from("the photo cannot be processed".to_string())))
    })
}

/// `(jpeg, width, height)`
type PyDerivative = (Py<PyBytes>, u32, u32);

/// Decodes a photo once and returns `(width, height, fingerprint, derivatives)`.
///
/// There is one upright JPEG per entry in `sizes`, which limits its long edge.
/// Photos are never enlarged. `quarters` turns the photo clockwise; the fingerprint
/// stays that of the file. If `whole` is given, a JPEG of this quality with all pixels,
/// not turned, comes first.
#[pyfunction]
#[pyo3(signature = (source, sizes, quarters=0, whole=None))]
fn process_photo(
    py: Python<'_>,
    source: Source,
    sizes: Vec<u32>,
    quarters: u8,
    whole: Option<u8>,
) -> PyResult<(u32, u32, String, Vec<PyDerivative>)> {
    let result = guarded(py, || {
        let bytes = source.read()?;
        let _turn = photo::wait_for_memory(&bytes);
        background::run(|| photo::process(&bytes, &sizes, quarters, whole))
    })
    .map_err(PyValueError::new_err)?;
    let derivatives = result
        .derivatives
        .into_iter()
        .map(|d| (PyBytes::new(py, &d.jpeg).unbind(), d.width, d.height))
        .collect();
    Ok((result.width, result.height, result.fingerprint, derivatives))
}

/// A drawing for `export_photo`, as a dictionary. The mask has one byte per pixel.
#[derive(FromPyObject)]
#[pyo3(from_item_all)]
struct Watermark {
    mask: Vec<u8>,
    width: u32,
    height: u32,
    place: String,
    size: f32,
    opacity: f32,
    color: [u8; 3],
}

impl TryFrom<Watermark> for finish::Mark {
    type Error = String;

    fn try_from(mark: Watermark) -> Result<Self, String> {
        Ok(Self {
            place: finish::Place::parse(&mark.place)?,
            mask: mark.mask,
            width: mark.width,
            height: mark.height,
            size: mark.size,
            opacity: mark.opacity,
            color: mark.color,
        })
    }
}

/// Renders a photo with Quick Fix adjustments (JSON), writes it to `target` and
/// returns its `(width, height)`.
///
/// `format` is `JPEG`, `PNG` or `TIFF`; `quality` applies to JPEG. `long_edge`
/// limits the finished, cropped photo. The photo is turned clockwise by `quarters`
/// before the adjustments. PNG and TIFF keep more than 8 bits per color if the photo
/// is only turned. `images` is the folder with the PNG files the adjustments refer to.
/// `sharpen` from 0 to 1 is for the finished size, `mark` is drawn on top, and
/// `max_bytes` lowers the quality of a JPEG until it is small enough.
#[pyfunction]
#[pyo3(signature = (source, target, format, quality=90, adjustments=None, long_edge=None, quarters=0, images=None, sharpen=0.0, mark=None, max_bytes=None))]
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
    images: Option<PathBuf>,
    sharpen: f32,
    mark: Option<Watermark>,
    max_bytes: Option<usize>,
) -> PyResult<(u32, u32)> {
    let format = export::Format::parse(format, quality).map_err(PyValueError::new_err)?;
    let mark = mark
        .map(finish::Mark::try_from)
        .transpose()
        .map_err(PyValueError::new_err)?;
    guarded(py, || {
        let photo = photo::open(&source.read()?, quarters)?;
        let unchanged =
            adjustments.is_none() && long_edge.is_none() && sharpen <= 0.0 && mark.is_none();
        let deep = unchanged
            .then(|| export::encode_deep(&photo, format))
            .flatten();
        let (size, file) = if let Some(file) = deep {
            ((photo.image.width(), photo.image.height()), file)
        } else {
            let mut photo =
                photo::render(photo, adjustments.as_deref(), long_edge, images.as_deref())?;
            finish::sharpen(&mut photo, sharpen);
            if let Some(mark) = &mark {
                finish::stamp(&mut photo, mark)?;
            }
            (
                (photo.width, photo.height),
                export::encode(photo, format, max_bytes)?,
            )
        };
        std::fs::write(&target, file).map_err(|e| e.to_string())?;
        Ok(size)
    })
    .map_err(|e: String| PyValueError::new_err(e))
}

/// A 1:1 JPEG detail, or None to use FinishedPhoto. As in FinishedPhoto.region,
/// rect is fractional and long_edge is the displayed width of the whole photo.
#[pyfunction]
#[pyo3(signature = (source, edits, quarters, rect, long_edge))]
fn try_jpeg_region(
    py: Python<'_>,
    source: Source,
    edits: Option<String>,
    quarters: u8,
    rect: [f64; 4],
    long_edge: u32,
) -> Option<Py<PyBytes>> {
    let jpeg = guarded(py, || {
        let edits = edits.as_deref();
        Ok::<_, String>(match source {
            Source::Bytes(bytes) => {
                photo::jpeg_region(Cursor::new(bytes), edits, quarters, rect, long_edge)
            }
            Source::Path(path) => {
                let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
                let reader = jpeg::Buffered(BufReader::with_capacity(128 * 1024, file));
                photo::jpeg_region(reader, edits, quarters, rect, long_edge)
            }
        })
    })
    .ok()??;
    Some(PyBytes::new(py, &jpeg).unbind())
}

/// Sequential 1:1 regions of one upright JPEG. Dropping this object closes
/// its file and frees its rows. Python never receives the uncompressed data.
#[pyclass(frozen)]
struct JpegWindow(std::sync::Mutex<photo::JpegWindow>);

#[pymethods]
impl JpegWindow {
    #[new]
    fn new(source: PathBuf, max_bytes: usize) -> Self {
        Self(std::sync::Mutex::new(photo::JpegWindow::new(
            source, max_bytes,
        )))
    }

    #[pyo3(signature = (edits, rect, width))]
    fn region(
        &self,
        py: Python<'_>,
        edits: Option<String>,
        rect: [f64; 4],
        width: u32,
    ) -> Option<(Py<PyBytes>, bool)> {
        let (bytes, restarted) = guarded(py, || {
            let mut reader = self.0.lock().map_err(|_| "reader closed".to_string())?;
            Ok::<_, String>(reader.region(edits.as_deref(), rect, width))
        })
        .ok()??;
        Some((PyBytes::new(py, &bytes).unbind(), restarted))
    }
}

/// A photo with Quick Fix adjustments (JSON) in full size, to cut parts from.
#[pyclass(frozen)]
struct FinishedPhoto(photo::Finished);

#[pymethods]
impl FinishedPhoto {
    #[new]
    #[pyo3(signature = (source, adjustments=None, quarters=0, images=None))]
    fn new(
        py: Python<'_>,
        source: Source,
        adjustments: Option<String>,
        quarters: u8,
        images: Option<PathBuf>,
    ) -> PyResult<Self> {
        guarded(py, || {
            let photo = photo::open(&source.read()?, quarters)?;
            photo::Finished::new(photo, adjustments.as_deref(), images.as_deref())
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
    /// which the whole photo would be `photo_width` wide. `grain` is for a photo that was
    /// finished without its film grain, as JSON.
    #[pyo3(signature = (part, photo_width, grain=None))]
    fn region(
        &self,
        py: Python<'_>,
        part: [f64; 4],
        photo_width: u32,
        grain: Option<String>,
    ) -> PyResult<Py<PyBytes>> {
        let jpeg = guarded(py, || self.0.region(part, photo_width, grain.as_deref()))
            .map_err(PyValueError::new_err)?;
        Ok(PyBytes::new(py, &jpeg).unbind())
    }
}

/// A RAW photo in linear Rec. 2020 with 16 bits per color, see `raw::Linear`.
#[pyclass(frozen)]
struct LinearPhoto(raw::Linear);

#[pymethods]
impl LinearPhoto {
    /// From the `values` of a sensor with `stride` values per row. The photo is the
    /// `area` (left, top, width, height), from whose corner the color `pattern`
    /// repeats. `matrix` leads from the balanced colors of the camera to Rec. 2020.
    #[staticmethod]
    #[allow(clippy::too_many_arguments)]
    fn from_mosaic(
        py: Python<'_>,
        values: PyBuffer<u16>,
        stride: usize,
        area: [usize; 4],
        pattern: Vec<u8>,
        black: [f32; 3],
        white: f32,
        balance: [f32; 3],
        matrix: [[f32; 3]; 3],
        flip: u8,
    ) -> PyResult<Self> {
        let values = values.to_vec(py)?;
        let sensor = raw::Sensor {
            stride,
            area,
            pattern,
            black,
            white,
            balance,
            matrix,
        };
        guarded(py, || {
            background::run(|| raw::Linear::from_mosaic(&values, &sensor))
        })
        .map(|photo| Self(photo.upright(flip)))
        .map_err(PyValueError::new_err)
    }

    /// From pixels that already are in linear Rec. 2020.
    #[staticmethod]
    fn from_pixels(
        py: Python<'_>,
        pixels: PyBuffer<u16>,
        width: usize,
        height: usize,
    ) -> PyResult<Self> {
        let pixels = pixels.to_vec(py)?;
        if pixels.len() != width * height * 3 {
            return Err(PyValueError::new_err("unexpected image size"));
        }
        Ok(Self(raw::Linear {
            width,
            height,
            pixels,
        }))
    }

    /// `(width, height)`
    #[getter]
    fn size(&self) -> (usize, usize) {
        (self.0.width, self.0.height)
    }

    /// What `from_pixels` takes, as bytes in the order of this computer.
    fn pixels(&self, py: Python<'_>) -> PyResult<Py<PyBytes>> {
        let pixels = &self.0.pixels;
        PyBytes::new_with(py, 2 * pixels.len(), |bytes| {
            for (bytes, value) in bytes.as_chunks_mut::<2>().0.iter_mut().zip(pixels) {
                *bytes = value.to_ne_bytes();
            }
            Ok(())
        })
        .map(Bound::unbind)
    }

    /// The same photo, small enough to try many profiles on it.
    fn small(&self, py: Python<'_>, long_edge: usize) -> PyResult<Self> {
        if long_edge == 0 {
            return Err(PyValueError::new_err("the size must not be 0"));
        }
        guarded(py, || Ok(self.0.small(long_edge)))
            .map(Self)
            .map_err(|e: String| PyValueError::new_err(e))
    }

    /// The photo with straight lines and bright corners, as far as the camera corrected
    /// them in `reference`, its picture. None if there is nothing to correct.
    fn corrected(&self, py: Python<'_>, reference: Vec<u8>) -> PyResult<Option<Self>> {
        guarded(py, || {
            background::run(|| {
                let reference = photo::open(&reference, 0)?.image.into_rgb8();
                let lens = lens::Lens::find(&self.0, &reference);
                Ok(lens.map(|lens| Self(lens.correct(&self.0))))
            })
        })
        .map_err(|e: String| PyValueError::new_err(e))
    }

    /// The photo in sRGB as a PPM file, with 16 bits per color if `deep`. It becomes as
    /// bright as `reference`, the picture the camera made of it, and gets the look of
    /// the camera `profile`. Without one, or an unknown one, that is the standard. It can
    /// also be JSON with values of the user, see `profile::Development`.
    #[pyo3(signature = (reference=None, deep=false, profile=None))]
    fn finish(
        &self,
        py: Python<'_>,
        reference: Option<Vec<u8>>,
        deep: bool,
        profile: Option<String>,
    ) -> PyResult<Py<PyBytes>> {
        let file = guarded(py, || {
            background::run(|| {
                let exposure = match reference {
                    Some(bytes) => {
                        let reference = photo::open(&bytes, 0)?.image.into_rgb8();
                        profile::matching_exposure(&self.0.pixels, 65535.0, &reference)
                    }
                    None => profile::USUAL_EXPOSURE,
                };
                let size = (self.0.width, self.0.height);
                let profile = profile.as_deref();
                profile::develop(&self.0.pixels, size, exposure, profile, deep)
            })
        })
        .map_err(|e: String| PyValueError::new_err(e))?;
        Ok(PyBytes::new(py, &file).unbind())
    }

    /// Finds a color chart and reads it, see `chart::Wanted` and `chart::Answer`, both as
    /// JSON.
    fn chart(&self, py: Python<'_>, wanted: &str) -> PyResult<String> {
        guarded(py, || chart::in_raw(&self.0, wanted)).map_err(PyValueError::new_err)
    }
}

/// Like `LinearPhoto.chart`, but in a finished picture. If the edits `adjustments` (JSON)
/// develop a scan of film, it is the chart of the developed photo.
#[pyfunction]
#[pyo3(signature = (source, wanted, adjustments=None))]
fn picture_chart(
    py: Python<'_>,
    source: Source,
    wanted: &str,
    adjustments: Option<&str>,
) -> PyResult<String> {
    guarded(py, || {
        chart::in_picture(&source.read()?, wanted, adjustments)
    })
    .map_err(PyValueError::new_err)
}

/// The profile (JSON) that turns colors of the camera into those of a film, from readings
/// of charts. None if they say too little. See `chart::fit`.
#[pyfunction]
fn film_profile(py: Python<'_>, charts: &str) -> PyResult<Option<String>> {
    guarded(py, || chart::fit(charts)).map_err(PyValueError::new_err)
}

/// Reads a lookup table: a .cube or .3dl file, or a HaldCLUT picture. The result is what
/// `lut.file` in adjustments refers to, once it is written to a file.
#[pyfunction]
fn read_table(py: Python<'_>, file: Vec<u8>) -> PyResult<Py<PyBytes>> {
    let table = guarded(py, || table::read(&file)).map_err(PyValueError::new_err)?;
    Ok(PyBytes::new(py, &table).unbind())
}

/// The lookup table of a profile (JSON), for finished pictures (`picture`), pictures like
/// those the profile was made from (`direct`), or footage in ACEScct (`acescct`). `stops`
/// makes the colors brighter first.
#[pyfunction]
#[pyo3(signature = (look, input, size, stops=0.0))]
fn profile_table(
    py: Python<'_>,
    look: &str,
    input: &str,
    size: usize,
    stops: f64,
) -> PyResult<Py<PyBytes>> {
    let table =
        guarded(py, || table::of_look(look, input, size, stops)).map_err(PyValueError::new_err)?;
    Ok(PyBytes::new(py, &table).unbind())
}

/// The lookup table of adjustments (JSON), as far as they treat all places alike.
#[pyfunction]
fn edits_table(py: Python<'_>, adjustments: &str) -> PyResult<Py<PyBytes>> {
    let table = guarded(py, || table::of_edits(adjustments)).map_err(PyValueError::new_err)?;
    Ok(PyBytes::new(py, &table).unbind())
}

/// A lookup table as a .cube file.
#[pyfunction]
fn cube_file(py: Python<'_>, table: Vec<u8>, title: &str) -> PyResult<String> {
    guarded(py, || table::cube(&table, title)).map_err(PyValueError::new_err)
}

/// A DNG camera profile (.dcp) of a calibration: `lights` are `(kelvin, matrix)`,
/// `from_xyz` leads from XYZ to the camera, and `to_rec2020` from its balanced colors to
/// Rec. 2020.
#[pyfunction]
fn camera_file(
    py: Python<'_>,
    name: &str,
    model: &str,
    from_xyz: [[f64; 3]; 3],
    to_rec2020: [[f64; 3]; 3],
    lights: Vec<(f64, [f64; 6])>,
) -> PyResult<Py<PyBytes>> {
    let camera = color_profiles::dcp::Camera {
        model,
        from_xyz,
        to_rec2020,
    };
    let lights: Vec<_> = lights
        .into_iter()
        .map(|(kelvin, matrix)| color_profiles::dcp::Light { kelvin, matrix })
        .collect();
    let file = color_profiles::dcp::write(name, &camera, &lights)
        .ok_or_else(|| PyValueError::new_err("a calibration needs a light"))?;
    Ok(PyBytes::new(py, &file).unbind())
}

/// Adjustments (JSON) that suit the photo: `exposure`, `color` and `crop`. Whatever is
/// fine or cannot be judged is missing. If the edits `adjustments` (JSON) develop a scan
/// of film, the suggestions are for the developed photo.
#[pyfunction]
#[pyo3(signature = (source, adjustments=None))]
fn suggest_adjustments(
    py: Python<'_>,
    source: Source,
    adjustments: Option<String>,
) -> PyResult<String> {
    guarded(py, || {
        let film = film::of_edits(adjustments.as_deref())?;
        let suggestion = auto::suggest(&source.read()?, film.as_ref())?;
        serde_json::to_string(&suggestion).map_err(|e| e.to_string())
    })
    .map_err(PyValueError::new_err)
}

/// Values (JSON) that develop a scan of film: `kind`, `black`, `white`, `brightness`,
/// `temperature`, `tint` and `crop`, the picture without what is around it, or null.
/// `kind` is `color`, `bw` or `slide`, or None to find out.
#[pyfunction]
#[pyo3(signature = (source, kind=None))]
fn analyze_film(py: Python<'_>, source: Source, kind: Option<&str>) -> PyResult<String> {
    let kind = match kind {
        None => None,
        Some("color") => Some(film::Kind::Color),
        Some("bw") => Some(film::Kind::Bw),
        Some("slide") => Some(film::Kind::Slide),
        Some(_) => return Err(PyValueError::new_err("unknown kind")),
    };
    guarded(py, || {
        let analysis = film::analyze(&source.read()?, kind)?;
        serde_json::to_string(&analysis).map_err(|e| e.to_string())
    })
    .map_err(PyValueError::new_err)
}

/// The JSON of the photos in `rows`, with the URLs of the images that exist.
#[pyfunction]
fn photo_list(py: Python<'_>, rows: Vec<list::Row>, images: list::Images) -> PyResult<Py<PyBytes>> {
    let json = guarded(py, || list::to_json(&rows, &images)).map_err(PyValueError::new_err)?;
    Ok(PyBytes::new(py, &json).unbind())
}

/// The JSON of the library photos in `rows`, with their projects in `links`. If the
/// project `within` is given, only its pairs count. `pairs` has those that no project
/// knows, or is `None` if the user wants to see both files.
#[pyfunction]
#[pyo3(signature = (rows, links, images, within=None, pairs=None))]
fn library_list(
    py: Python<'_>,
    rows: Vec<list::LibraryRow>,
    links: Vec<list::LinkRow>,
    images: list::Images,
    within: Option<String>,
    pairs: Option<HashMap<String, String>>,
) -> PyResult<Py<PyBytes>> {
    let json = guarded(py, || {
        list::library_json(&rows, &links, &images, within.as_deref(), pairs.as_ref())
    })
    .map_err(PyValueError::new_err)?;
    Ok(PyBytes::new(py, &json).unbind())
}

/// From now on, what this thread asks for gives way to everything else on the computer.
/// There is no way back, so the thread must be one of its own.
#[pyfunction]
fn work_in_background() {
    background::enter();
}

/// Short descriptions of what image files show, for `similar_pairs`. Files that cannot
/// be read have none.
#[pyfunction]
fn describe_photos(py: Python<'_>, paths: Vec<PathBuf>) -> Vec<Option<Py<PyBytes>>> {
    let looks = py.detach(|| similar::describe_files(&paths));
    let bytes = |look: Vec<u8>| PyBytes::new(py, &look).unbind();
    looks.into_iter().map(|look| look.map(bytes)).collect()
}

/// Pairs of photos that show nearly the same, as positions in `photos`. A photo is its
/// description and the time it was taken in seconds, if known. The photos before
/// `first_new` are not compared with each other.
#[pyfunction]
fn similar_pairs(
    py: Python<'_>,
    photos: Vec<(Vec<u8>, Option<f64>)>,
    first_new: usize,
) -> PyResult<Vec<(usize, usize)>> {
    guarded(py, || similar::pairs(&photos, first_new)).map_err(PyValueError::new_err)
}

/// Camera profiles as `(id, name, maker, description, measured)`, in the order to show
/// them. `maker` is empty for the one that suits all cameras.
#[pyfunction]
fn camera_profiles() -> Vec<(&'static str, &'static str, &'static str, &'static str, bool)> {
    profile::all()
        .iter()
        .map(|p| {
            let measured = p.origin == profile::Origin::Measured;
            (&*p.id, &*p.name, &*p.maker, &*p.description, measured)
        })
        .collect()
}

/// Refuses photos with more pixels from now on, before they need memory.
#[pyfunction]
fn limit_pixels(pixels: u64) {
    photo::limit_pixels(pixels);
}

/// Merges photos and writes the result to `target` as a JPEG. Returns its size.
///
/// Each photo is `(path, quarters, focal)`: how often to turn it, and the focal length as
/// on 35 mm film or `None`. `kind` is `hdr` or `panorama`, `shape` is `flat`, `cylinder`,
/// `sphere` or `None` for the one that suits the photos. If a photo has too little in
/// common with the others, the ValueError has its position as the second argument.
/// `most_pixels` limits the size of the result.
#[pyfunction]
#[pyo3(signature = (photos, target, kind, shape=None, quality=95, most_pixels=None))]
fn merge_photos(
    py: Python<'_>,
    photos: Vec<(PathBuf, u8, Option<f64>)>,
    target: PathBuf,
    kind: &str,
    shape: Option<&str>,
    quality: u8,
    most_pixels: Option<f64>,
) -> PyResult<(u32, u32)> {
    let shape = match shape {
        None => None,
        Some("flat") => Some(merge::Shape::Flat),
        Some("cylinder") => Some(merge::Shape::Cylinder),
        Some("sphere") => Some(merge::Shape::Sphere),
        Some(_) => return Err(PyValueError::new_err("unknown shape")),
    };
    let kind = match kind {
        "hdr" => merge::Kind::Hdr,
        "panorama" => merge::Kind::Panorama(shape),
        _ => return Err(PyValueError::new_err("unknown kind")),
    };
    if !(2..=100).contains(&photos.len()) {
        return Err(PyValueError::new_err("2 to 100 photos are needed"));
    }
    let inputs: Vec<merge::Input> = photos
        .into_iter()
        .map(|(path, quarters, focal)| merge::Input {
            path,
            quarters,
            focal: focal.filter(|focal| (4.0..=3000.0).contains(focal)),
        })
        .collect();
    guarded(py, || {
        let merge::Merged { image, icc } = merge::merge(&inputs, kind, most_pixels)?;
        let file = jpeg::encode(
            &image,
            icc.as_deref(),
            quality,
            jpeg_encoder::SamplingFactor::F_1_1,
        )?;
        std::fs::write(&target, file).map_err(|e| e.to_string())?;
        Ok(image.dimensions())
    })
    .map_err(|problem| match problem {
        merge::Problem::Unrelated(photo) => {
            PyValueError::new_err(("the photo has too little in common", photo))
        }
        merge::Problem::Other(message) => PyValueError::new_err(message),
    })
}

/// Where the first layer of the adjustments (JSON) applies: `(width, height, mask)` with a
/// value from 0 to 255 for each pixel of the photo. `images` has the images of its mask.
#[pyfunction]
#[pyo3(signature = (source, adjustments, images=None))]
fn layer_mask(
    py: Python<'_>,
    source: Source,
    adjustments: String,
    images: Option<PathBuf>,
) -> PyResult<(u32, u32, Py<PyBytes>)> {
    let (width, height, mask) = guarded(py, || {
        let photo = photo::open(&source.read()?, 0)?;
        photo::layer_mask(photo, &adjustments, images.as_deref())
    })
    .map_err(|e: String| PyValueError::new_err(e))?;
    Ok((width, height, PyBytes::new(py, &mask).unbind()))
}

/// Moves the edge of a mask, which has a value for each pixel of the photo, to the edges in
/// the photo, by up to `radius` pixels.
#[pyfunction]
fn refine_mask(
    py: Python<'_>,
    source: Source,
    mask: Vec<u8>,
    radius: usize,
) -> PyResult<Py<PyBytes>> {
    let refined = guarded(py, || {
        photo::refine_mask(photo::open(&source.read()?, 0)?, &mask, radius)
    })
    .map_err(|e: String| PyValueError::new_err(e))?;
    Ok(PyBytes::new(py, &refined).unbind())
}

#[pymodule]
fn arciva_imaging(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add("SOURCE", env!("ARCIVA_SOURCE"))?;
    module.add("LIGHTCRAFT_LICENSE", include_str!("LightCraft-LICENSE.txt"))?;
    module.add_class::<FinishedPhoto>()?;
    module.add_class::<JpegWindow>()?;
    module.add_class::<LinearPhoto>()?;
    module.add_function(wrap_pyfunction!(limit_pixels, module)?)?;
    module.add_function(wrap_pyfunction!(process_photo, module)?)?;
    module.add_function(wrap_pyfunction!(try_jpeg_region, module)?)?;
    module.add_function(wrap_pyfunction!(merge_photos, module)?)?;
    module.add_function(wrap_pyfunction!(export_photo, module)?)?;
    module.add_function(wrap_pyfunction!(suggest_adjustments, module)?)?;
    module.add_function(wrap_pyfunction!(analyze_film, module)?)?;
    module.add_function(wrap_pyfunction!(describe_photos, module)?)?;
    module.add_function(wrap_pyfunction!(similar_pairs, module)?)?;
    module.add_function(wrap_pyfunction!(camera_profiles, module)?)?;
    module.add_function(wrap_pyfunction!(picture_chart, module)?)?;
    module.add_function(wrap_pyfunction!(film_profile, module)?)?;
    module.add_function(wrap_pyfunction!(read_table, module)?)?;
    module.add_function(wrap_pyfunction!(profile_table, module)?)?;
    module.add_function(wrap_pyfunction!(edits_table, module)?)?;
    module.add_function(wrap_pyfunction!(cube_file, module)?)?;
    module.add_function(wrap_pyfunction!(camera_file, module)?)?;
    module.add_function(wrap_pyfunction!(layer_mask, module)?)?;
    module.add_function(wrap_pyfunction!(refine_mask, module)?)?;
    module.add_function(wrap_pyfunction!(library_list, module)?)?;
    module.add_function(wrap_pyfunction!(work_in_background, module)?)?;
    module.add_function(wrap_pyfunction!(photo_list, module)?)
}
