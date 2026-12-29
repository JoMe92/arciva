## Interface

`arciva_imaging.try_jpeg_region(source, edits, quarters, rect, long_edge)` returns JPEG bytes or `None`. Give it the same path or encoded bytes, complete edits JSON and quarter turns as `FinishedPhoto`. The rectangle is a fraction of the full photo, in the order x, y, width, height. As in `FinishedPhoto.region`, the last argument is the displayed **width** of the whole photo, including for portraits. A caller that receives `None` uses the full renderer, including its error handling.

## Which photos qualify

- The image has more than 60 million pixels and fits the existing limits for a full decode. The requested width matches the original. The part including the filter margin has at most 18 million pixels, enough for a 4K view with a 20% margin per side.
- The decoder sees an upright baseline JPEG with three 8-bit YCbCr components in a single scan. It declines embedded ICC profiles, gain maps and multiple pictures. It requires the complete scan header in the first input buffer and an end marker at the end of the file.
- There is no rotation, flip, crop or other edit except simple exposure within the schema range from −1000 to +1000. The neutral controls that the backend adds to the exposure and crop tools are allowed. Unknown fields opt out.

## How it works

The same Rust decoder that reads full JPEGs converts complete codec stripes to RGB. It passes through the preceding rows, retains only the requested columns of the needed rows and stops after the last stripe they touch. File reads use a bounded buffer. Decoding the complete stripe preserves chroma interpolation at the left and right edges.

The part includes neighbouring pixels for the Lanczos filter. Arciva applies the verified local edit with the existing renderer and uses the same fractional crop, rounding, quality and JPEG encoder as for a finished photo. This path creates no sidecar or persistent cache. Its cost still depends on the vertical position. A finished photo should take precedence for repeated views.
