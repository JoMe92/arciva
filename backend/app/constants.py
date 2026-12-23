from __future__ import annotations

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

# DNG files support embedded XMP writes, so we treat them as RAW files that do
# not require sidecar generation.
EMBEDDED_RAW_EXTENSIONS: set[str] = {".dng"}
