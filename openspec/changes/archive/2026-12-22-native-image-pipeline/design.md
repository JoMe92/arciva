## Context

Arciva runs on small machines. Image work happens in the arq worker (import) and in the API process (export). Chroma Lab already contains the edit pipeline in Rust and, since its native release, renders a 24 MP export in 0.2–2.3 s on a Raspberry Pi 5.

## Decisions

**One native module without a Python fallback.** Two implementations would drift apart and produce different pixels. The module is built with maturin against the stable ABI, so one wheel per CPU architecture is enough. Docker cross-compiles the wheel instead of compiling under emulation.

**Two functions.** `process_photo(source, sizes)` returns size, fingerprint and encoded derivatives from one decode. `render_photo(source, adjustments, long_edge)` returns RGB pixels; Pillow keeps encoding JPEG, PNG and TIFF. Both release the GIL.

**Resize before editing.** A resized export is scaled first and edited afterwards. This is faster, and sharpening and grain then match the preview better.

**Exact fingerprint.** The fingerprint is a BLAKE3 hash of the decoded pixels. It still finds copies that differ only in metadata. Old average hashes have a different length and simply never match new ones.

**Colour profiles are kept.** Derivatives and exports carry the ICC profile of the source, so wide-gamut phone photos keep their colours.

**Versioned URLs.** Image URLs contain the content hash and the variant (`?v=<hash>-<variant>`). They can be cached forever; the URL changes when a better preview becomes available. URLs without a version are revalidated by ETag.

**Preview fallback.** The preview route serves `preview_2048`, then `preview_raw`, then `thumb_1024`. Existing photos are sharp immediately and improve when the background job reaches them.

**Session activity is written at most every five minutes.** `last_seen_at` is informational and does not extend the session.

**RAW exports are developed with LibRaw** when no paired JPEG exists. A photo that cannot be rendered fails the job with its file name instead of producing a mislabelled file.

## Risks

- Rust builds take minutes on a Pi. The published Docker image already contains the module.
- Memory for one 24 MP export is about 300 MB. Exports render one photo at a time.
