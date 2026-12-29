//! Offline JPEG export. The Android caller owns the source and destination, including
//! their lifetime. The renderer never receives a path, account or network address.
use image::{imageops, ImageBuffer, Rgba};
use jpeg_encoder::{ColorType, Encoder};
use quickfix_renderer::{operations, QuickFixAdjustments};
use std::io::Write;
use std::sync::OnceLock;

#[cfg(target_os = "android")]
mod android;

const MAX_PIXELS: u32 = 24_000_000;

fn dimensions(width: u32, height: u32) -> bool {
    width.min(height) > 0 && width.max(height) <= u16::MAX as u32 && width * height <= MAX_PIXELS
}

fn adjustments(json: &str) -> Option<QuickFixAdjustments> {
    // A scan needs the film developer first. External tables, patches and object masks
    // have other inputs. Never turn a missing input into an incomplete export.
    if json.len() > 4_000_000 {
        return None;
    }
    let value: serde_json::Value = serde_json::from_str(json).ok()?;
    if value.get("film").is_some()
        || value.get("lut").is_some()
        || value.pointer("/look/adjustments/lut").is_some()
    {
        return None;
    }
    let edits: QuickFixAdjustments = serde_json::from_value(value).ok()?;
    edits.image_names().is_empty().then_some(edits)
}

/// Leave room for Android and the editor even on a phone with many cores.
fn pool() -> Option<&'static rayon::ThreadPool> {
    static POOL: OnceLock<Option<rayon::ThreadPool>> = OnceLock::new();
    POOL.get_or_init(|| {
        let cores = std::thread::available_parallelism().map_or(1, usize::from);
        rayon::ThreadPoolBuilder::new()
            .num_threads(cores.saturating_sub(1).clamp(1, 3))
            .build()
            .ok()
    })
    .as_ref()
}

/// The input is opaque, upright sRGB. Resize after cropping, never enlarge.
pub fn export(
    rgba: &[u8],
    width: u32,
    height: u32,
    json: &str,
    edge: u32,
    quality: u8,
    output: impl Write,
) -> Option<()> {
    if !dimensions(width, height)
        || rgba.len() != (width * height * 4) as usize
        || !(1..=100).contains(&quality)
    {
        return None;
    }
    // A copy in its original size needs no second full-resolution pixel buffer.
    if json == "{}" && (edge == 0 || edge >= width.max(height)) {
        return Encoder::new(output, quality)
            .encode(rgba, width as u16, height as u16, ColorType::Rgba)
            .ok();
    }
    let edits = adjustments(json)?;
    let (pixels, w, h) = pool()?
        .install(|| operations::final_render_tiled(rgba, width, height, &edits, None).ok())?;
    let image = ImageBuffer::<Rgba<u8>, _>::from_raw(w, h, pixels)?;
    let image = if edge > 0 && edge < w.max(h) {
        let scale = edge as f64 / w.max(h) as f64;
        let size = |length| ((length as f64 * scale).round() as u32).max(1);
        imageops::resize(&image, size(w), size(h), imageops::FilterType::Lanczos3)
    } else {
        image
    };
    Encoder::new(output, quality)
        .encode(
            &image,
            image.width().try_into().ok()?,
            image.height().try_into().ok()?,
            ColorType::Rgba,
        )
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn applies_edits_before_resizing_and_keeps_the_source() {
        let source = [64, 64, 64, 255].repeat(64 * 32);
        let mut jpeg = vec![];
        let edits =
            r#"{"exposure":{"exposure":1},"crop":{"rect":{"x":0,"y":0,"width":0.5,"height":1}}}"#;
        export(&source, 64, 32, edits, 16, 95, &mut jpeg).unwrap();
        let image = image::load_from_memory(&jpeg).unwrap().to_rgb8();
        assert_eq!(image.dimensions(), (16, 16));
        assert!(image.get_pixel(0, 0).0[0] > 70);
        assert_eq!(source, [64, 64, 64, 255].repeat(64 * 32));
    }

    #[test]
    fn a_copy_keeps_its_size_and_colors() {
        let source = [64, 32, 16, 255].repeat(48 * 32);
        let mut jpeg = vec![];
        export(&source, 48, 32, "{}", 500, 94, &mut jpeg).unwrap();
        let image = image::load_from_memory(&jpeg).unwrap().to_rgb8();
        assert_eq!(image.dimensions(), (48, 32));
        assert!(image.get_pixel(10, 12).0[0].abs_diff(64) <= 2);
    }

    #[test]
    fn brush_and_repair_are_part_of_the_render() {
        let source = [64, 64, 64, 255].repeat(128 * 128);
        let edits = r#"{
            "layers":[{"adjustments":{"exposure":{"exposure":1}},
                "mask":[{"type":"brush","strokes":[{"points":[0.5,0.5],"radius":0.2,"hardness":1}]}]}],
            "retouch":[{"type":"heal","strokes":[{"points":[0.1,0.1],"radius":0.03}],"offset":[0.2,0.1]}]
        }"#;
        let mut jpeg = vec![];
        export(&source, 128, 128, edits, 0, 94, &mut jpeg).unwrap();
        let image = image::load_from_memory(&jpeg).unwrap().to_rgb8();
        let center = image.get_pixel(64, 64).0[0];
        let corner = image.get_pixel(2, 2).0[0];
        assert!(center > corner + 10);
        assert!(corner.abs_diff(64) <= 2);
    }

    #[test]
    fn never_ignores_missing_resources_or_invalid_input() {
        for json in [
            r#"{"film":{}}"#,
            r#"{"lut":{"externalId":"x"}}"#,
            r#"{"look":{"adjustments":{"lut":{}}}}"#,
            r#"{"layers":[{"mask":[{"type":"image","image":"subject"}]}]}"#,
            r#"{"retouch":[{"type":"patch","image":"fill","rect":[0.2,0.3,0.1,0.1]}]}"#,
            "broken",
        ] {
            assert!(adjustments(json).is_none());
        }
        assert!(!dimensions(1, u32::MAX));
        assert!(!dimensions(5000, 5000));
        assert!(export(&[], 64, 32, "{}", 0, 90, vec![]).is_none());
        assert!(export(&[0; 4], 1, 1, "{}", 0, 0, vec![]).is_none());
    }
}
