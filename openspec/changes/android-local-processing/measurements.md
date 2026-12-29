## Device check

On 29 December 2026 a Redmi A3 (Android 15, armeabi-v7a) ran the release build of
`mobile/android/renderer/examples/measure.rs`. The process created its own pixels,
changed exposure, contrast and saturation, and wrote a JPEG at quality 90. It
decoded each result and checked its dimensions outside the timed interval.

| Pixels | Run 1 | Run 2 | Run 3 | Peak resident memory so far |
| --- | ---: | ---: | ---: | ---: |
| 640 × 480 | 76.5 ms | 89.2 ms | 69.4 ms | 8,548 KiB |
| 2048 × 1536 | 577.5 ms | 579.3 ms | 573.8 ms | 53,456 KiB |
| 4000 × 3000 | 2230.4 ms | 2226.5 ms | 2247.1 ms | 156,060 KiB |

The peak includes generating the input and checking the JPEG in the same process.
The times exclude decoding from the gallery, saving through MediaStore and running
the interface. These figures describe the native path alone. They do not measure
the speed difference to the previous version or the frame rate of the editor.

A separate Android process loaded the shared library, passed a software Bitmap
and a file descriptor through JNI and opened the JPEG with BitmapFactory.
The 640 × 480 source stayed RGB (64, 32, 16). After one stop of exposure and
a resize the 300 × 225 copy was RGB (128, 63, 31) at the sampled position.

## Repeating the measurement

With an NDK on a Linux x64 build host and an attached 32-bit ARM Android phone,
run from `mobile/android/renderer`. Choose the target and compiler for the phone.

```bash
rustup target add armv7-linux-androideabi
export CARGO_TARGET_ARMV7_LINUX_ANDROIDEABI_LINKER="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin/armv7a-linux-androideabi26-clang"
cargo build --locked --release --example measure --target armv7-linux-androideabi
name="/data/local/tmp/arciva-measure-$$"
adb push target/armv7-linux-androideabi/release/examples/measure "$name"
adb shell chmod 755 "$name"
adb shell "$name"
adb shell rm "$name"
```

For the Raspberry Pi build, Rust's linker used the libraries of NDK r28c directly.
No APK was installed on the phone for either measurement.

## Preview check

A generated 192 × 128 image exercised every channel value. The tables from the
bundled Chroma Lab WebAssembly module matched the full render for exposure and
tint, levels and temperature, and a red curve. The WebGL 2 shader also matched
all 24,576 reference pixels using software WebGL in headless Chromium. This
checks the mapping. The worker times the real graphics driver on the device.
