//! Stamps the module with a checksum of its sources, so that the backend notices a module
//! that was built from others. See `backend/app/native_module.py`.

use std::fs;
use std::path::PathBuf;

fn main() {
    let mut files: Vec<PathBuf> = fs::read_dir("src")
        .expect("src")
        .map(|entry| entry.expect("file in src").path())
        .collect();
    files.push("Cargo.toml".into());
    files.sort_by_key(|path| path.file_name().map(|name| name.to_owned()));

    let mut checksum = !0;
    for path in &files {
        let name = path.file_name().and_then(|name| name.to_str());
        checksum = crc32(checksum, name.expect("file name").as_bytes());
        // Git writes other line ends on Windows. A computer that helps a server on Linux
        // has to have the same checksum.
        let mut source = fs::read(path).expect("source file");
        if path.extension().is_none_or(|ext| ext != "bin") {
            source.retain(|byte| *byte != b'\r');
        }
        checksum = crc32(checksum, &source);
    }
    println!("cargo:rustc-env=ARCIVA_SOURCE={:08x}", !checksum);
    println!("cargo:rerun-if-changed=src");
    println!("cargo:rerun-if-changed=Cargo.toml");
    println!("cargo:rerun-if-changed=build.rs");
}

/// The CRC-32 of zlib, which Python has too.
fn crc32(start: u32, bytes: &[u8]) -> u32 {
    bytes.iter().fold(start, |crc, byte| {
        (0..8).fold(crc ^ u32::from(*byte), |crc, _| {
            (crc >> 1) ^ (0xEDB8_8320 & (crc & 1).wrapping_neg())
        })
    })
}
