## Why

Rendering an adjusted 100 megapixel photo can take more than a gigabyte before the first detail appears. A limit on the finished photos still allows several full renders, exports and gallery jobs to start together. Waiting for one of them can cost more than decoding the requested part.

## What Changes

- Let a visible region, exports, galleries and local preview generation draw from the same pool of work in a process. Estimate memory before a render, let a large job run alone if necessary and let waiting background work advance between groups of interactive requests.
- Use the original pixels directly for eligible JPEG regions. Share equal work. Keep the existing renderer for all other cases, including RAW development, transformations and masks that cannot be evaluated on a part.
- Bound reusable results by memory and age. Repeated movement on a machine with headroom can populate the existing full-photo cache. Avoid a persistent pyramid for every original.

## Impact

The region request, account checks, files on disk and output stay the same. A separate worker process has its own limits. Memory estimates guide scheduling and do not replace the safety checks in the decoder. See [photo derivatives](../../specs/photo-derivatives/spec.md) and [compute helpers](../../specs/compute-helpers/spec.md).
