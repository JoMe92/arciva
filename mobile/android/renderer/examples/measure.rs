//! A repeatable on-device measurement with generated pixels. No gallery access.
use std::time::Instant;

fn main() {
    for (width, height) in [(640, 480), (2048, 1536), (4000, 3000)] {
        let pixels: Vec<u8> = (0..width * height)
            .flat_map(|i| [(i % width) as u8, (i / width) as u8, (i / 9) as u8, 255])
            .collect();
        let edits =
            r#"{"exposure":{"exposure":0.35,"contrast":1.12},"color":{"saturation":-0.08}}"#;
        for run in 1..=3 {
            let start = Instant::now();
            let mut jpeg = Vec::new();
            arciva_android::export(&pixels, width, height, edits, 0, 90, &mut jpeg).unwrap();
            let elapsed = start.elapsed();
            let image = image::load_from_memory(&jpeg).unwrap();
            assert_eq!((image.width(), image.height()), (width, height));
            println!(
                "{width}x{height} run {run} {:.1} ms, {} bytes",
                elapsed.as_secs_f64() * 1000.,
                jpeg.len()
            );
        }
        if let Ok(status) = std::fs::read_to_string("/proc/self/status") {
            if let Some(peak) = status.lines().find(|line| line.starts_with("VmHWM:")) {
                println!("Peak resident memory so far: {peak}");
            }
        }
    }
}
