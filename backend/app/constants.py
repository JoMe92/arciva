from __future__ import annotations

from datetime import timedelta

# Normalized extension sets used for JPEG/RAW detection and metadata writes.
# All entries should be lowercase and include the leading dot.
JPEG_EXTENSIONS: set[str] = {".jpg", ".jpeg"}
# The frontend has the same list in shared/photoFiles.ts.
RAW_EXTENSIONS: set[str] = {
    ".3fr",
    ".arw",
    ".cr2",
    ".cr3",
    ".crw",
    ".dcr",
    ".dng",
    ".erf",
    ".fff",
    ".iiq",
    ".kdc",
    ".mef",
    ".mos",
    ".mrw",
    ".nef",
    ".nrw",
    ".orf",
    ".ori",
    ".pef",
    ".raf",
    ".raw",
    ".rw2",
    ".rwl",
    ".sr2",
    ".srf",
    ".srw",
    ".x3f",
}

# The frontend has the same list in shared/photoFiles.ts.
VIDEO_EXTENSIONS: set[str] = {
    ".3gp",
    ".avi",
    ".m2ts",
    ".m4v",
    ".mkv",
    ".mov",
    ".mp4",
    ".mpeg",
    ".mpg",
    ".mts",
    ".webm",
    ".wmv",
}

#: What `detect_asset_format` calls them.
VIDEO_FORMATS: set[str] = {ext.lstrip(".").upper() for ext in VIDEO_EXTENSIONS}

# DNG files support embedded XMP writes, so we treat them as RAW files that do
# not require sidecar generation.
EMBEDDED_RAW_EXTENSIONS: set[str] = {".dng"}

#: All that Arciva stores as a photo or film.
PHOTO_EXTENSIONS: set[str] = (
    JPEG_EXTENSIONS
    | RAW_EXTENSIONS
    | VIDEO_EXTENSIONS
    | {".avif", ".gif", ".heic", ".heif", ".hif", ".png", ".tif", ".tiff", ".webp"}
)

#: After this, nobody is uploading a photo any more.
UPLOAD_TIME = timedelta(days=1)
