#!/usr/bin/env bash
# Run before Gradle. Without the NDK a local debug build can still use WebAssembly.
set -euo pipefail
cd "$(dirname "$0")"
ndk=${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-}}
case "$(uname -s)" in
  Darwin) host=darwin-x86_64 ;;
  Linux) host=linux-x86_64 ;;
  *) echo "Use a Linux or macOS build host." >&2; exit 1 ;;
esac
bin="$ndk/toolchains/llvm/prebuilt/$host/bin"
build_renderer() {
  local abi="$1" target="$2" compiler="$3" key flags=
  key="CARGO_TARGET_$(echo "$target" | tr '[:lower:]-' '[:upper:]_')"
  # Phones with memory pages of 16 KB do not load a library that is aligned for 4 KB. They are all 64-bit.
  case "$abi" in *64*) flags="-Clink-arg=-Wl,-z,max-page-size=16384" ;; esac
  test -x "$bin/${compiler}26-clang" || { echo "Set ANDROID_NDK_HOME to an installed NDK (r28 or newer)." >&2; exit 1; }
  rustup target add "$target"
  env "${key}_LINKER=$bin/${compiler}26-clang" "${key}_RUSTFLAGS=$flags" cargo build --lib --locked --release --target "$target" --target-dir target
  if [ -n "$flags" ] && ! "$bin/llvm-readelf" -lW "target/$target/release/libarciva_android.so" |
    awk '$1 == "LOAD" { seen = 1; if ($NF != "0x4000") bad = 1 } END { exit bad || !seen }'; then
    echo "The renderer for $abi is not aligned for memory pages of 16 KB." >&2; exit 1
  fi
  mkdir -p "../app/build/renderer/$abi"
  cp "target/$target/release/libarciva_android.so" "../app/build/renderer/$abi/"
}
build_renderer arm64-v8a aarch64-linux-android aarch64-linux-android
build_renderer x86_64 x86_64-linux-android x86_64-linux-android
# Keep the APK installable on 32-bit phones too.
build_renderer armeabi-v7a armv7-linux-androideabi armv7a-linux-androideabi
build_renderer x86 i686-linux-android i686-linux-android
