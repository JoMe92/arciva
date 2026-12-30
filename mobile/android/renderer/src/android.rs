use jni::objects::{JObject, JString};
use jni::sys::{jboolean, jint, jobject};
use jni::{EnvUnowned, Outcome};
use std::fs::File;
use std::io::{BufWriter, Write};
use std::os::fd::BorrowedFd;

type Env = *mut jni::sys::JNIEnv;

// android/bitmap.h. Lock only a software bitmap allocated for this call. Android
// may pad rows, whereas the renderer expects contiguous RGBA.
#[repr(C)]
#[derive(Default)]
struct Info {
    width: u32,
    height: u32,
    stride: u32,
    format: i32,
    flags: u32,
}

#[link(name = "jnigraphics")]
extern "C" {
    fn AndroidBitmap_getInfo(env: Env, bitmap: jobject, info: *mut Info) -> jint;
    fn AndroidBitmap_lockPixels(env: Env, bitmap: jobject, pixels: *mut *mut u8) -> jint;
    fn AndroidBitmap_unlockPixels(env: Env, bitmap: jobject) -> jint;
}

struct Locked(Env, jobject);
impl Drop for Locked {
    fn drop(&mut self) {
        // SAFETY: constructed only after successful lock, within the same JNI call.
        unsafe { AndroidBitmap_unlockPixels(self.0, self.1) };
    }
}

#[no_mangle]
pub extern "system" fn Java_io_github_jome92_arciva_library_DeviceRenderer_render(
    mut env: EnvUnowned,
    _this: JObject,
    bitmap: JObject,
    edits: JString,
    edge: jint,
    quality: jint,
    fd: jint,
) -> jboolean {
    // with_env catches panics before they cross JNI. Kotlin removes a partial file.
    let result = env.with_env(|env| -> jni::errors::Result<_> {
        let edits = edits.try_to_string(env)?;
        Ok(render(env, &bitmap, &edits, edge, quality, fd))
    });
    matches!(result.into_outcome(), Outcome::Ok(Some(())))
}

fn render(
    env: &jni::Env<'_>,
    bitmap: &JObject,
    edits: &str,
    edge: jint,
    quality: jint,
    fd: jint,
) -> Option<()> {
    let env = env.get_raw();
    let bitmap = bitmap.as_raw();
    let mut info = Info::default();
    let mut pixels = std::ptr::null_mut();
    // SAFETY: the Java arguments are local references valid throughout the call.
    if unsafe { AndroidBitmap_getInfo(env, bitmap, &mut info) } != 0
            || info.format != 1 // ANDROID_BITMAP_FORMAT_RGBA_8888
            || !super::dimensions(info.width, info.height)
            || info.stride != info.width * 4
            || fd < 0
    {
        return None;
    }
    // SAFETY: Kotlin keeps the destination descriptor open until this method returns.
    let file = File::from(
        unsafe { BorrowedFd::borrow_raw(fd) }
            .try_clone_to_owned()
            .ok()?,
    );
    let mut out = BufWriter::new(file);
    // SAFETY: Android writes the pointer on success and keeps it valid until unlock.
    if unsafe { AndroidBitmap_lockPixels(env, bitmap, &mut pixels) } != 0 {
        return None;
    }
    let _lock = Locked(env, bitmap);
    if pixels.is_null() {
        return None;
    }
    // SAFETY: checked the layout and bounds above. The bitmap is private to the export.
    let rgba = unsafe { std::slice::from_raw_parts(pixels, (info.stride * info.height) as usize) };
    super::export(
        rgba,
        info.width,
        info.height,
        edits,
        edge.try_into().ok()?,
        quality.try_into().ok()?,
        &mut out,
    )?;
    out.flush().ok()
}
