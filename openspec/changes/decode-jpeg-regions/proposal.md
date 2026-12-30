## Why

Checking focus on a 100 megapixel photo currently needs about 285 MiB for one RGB copy. Applying exposure to the whole photo also creates temporary buffers, even when only a small rectangle is visible.

## What Changes

Read eligible upright JPEGs one stripe at a time for the first 1:1 view. Keep the requested pixels and the margin for filtering, apply only verified local edits and use the existing region encoder. Return control to the full renderer for all other cases.

## Impact

- [Photo derivatives](specs/photo-derivatives/spec.md) and the native Python module. The HTTP contract, original, previews and exports stay the same.
- Use the Rust JPEG decoder already in the build. No system codec or additional files are needed.
- The decoder must still pass through the rows above the rectangle. Reuse an already finished photo when panning.
