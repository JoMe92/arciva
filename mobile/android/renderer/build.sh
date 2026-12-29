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
  local abi="$1" target="$2" compiler="$3" key
  key="CARGO_TARGET_$(echo "$target" | tr '[:lower:]-' '[:upper:]_')_LINKER"
  test -x "$bin/${compiler}26-clang" || { echo "Set ANDROID_NDK_HOME to an installed NDK (r28 or newer)." >&2; exit 1; }
  rustup target add "$target"
  env "$key=$bin/${compiler}26-clang" cargo build --lib --locked --release --target "$target" --target-dir target
  mkdir -p "../app/build/renderer/$abi"
  cp "target/$target/release/libarciva_android.so" "../app/build/renderer/$abi/"
}
build_renderer arm64-v8a aarch64-linux-android aarch64-linux-android
build_renderer x86_64 x86_64-linux-android x86_64-linux-android
# Keep the APK installable on 32-bit phones too.
build_renderer armeabi-v7a armv7-linux-androideabi armv7a-linux-androideabi
build_renderer x86 i686-linux-android i686-linux-android
