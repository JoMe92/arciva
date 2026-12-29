# Export service

Creates image files with the saved edits. For the view of a user, see [Exporting](../user-guide/exporting.md). The binding requirements are in [`openspec/specs/photo-export`](../../openspec/specs/photo-export/spec.md).

| Part | File |
| --- | --- |
| Routes | `backend/app/routers/export_jobs.py` |
| Job and files | `backend/app/services/export_jobs.py` |
| Pages of drafts | `backend/app/services/creation_pages.py` |
| Drawing of the watermark | `backend/app/services/watermark.py` |
| Metadata | `backend/app/services/export_metadata.py` |
| Decoding, edits, encoding | `native/src/export.rs` |
| Sharpening, watermark | `native/src/finish.rs` |
| Table | `ExportJob` in `backend/app/models.py` |

## Requests

| Request | Purpose |
| --- | --- |
| `POST /v1/export-jobs` | Create and start a job |
| `GET /v1/export-jobs` | List own jobs |
| `GET /v1/export-jobs/{id}` | State. With `?known_files=N`, it waits up to 10 seconds for something new. |
| `POST /v1/export-jobs/{id}:cancel` | Stop, and remove the files |
| `GET /v1/export-jobs/{id}/download` | The finished file |

```json
{
  "project_id": "…",
  "photo_ids": ["…"],
  "settings": { "output_format": "JPEG", "size_mode": "resize", "long_edge": 2048, "jpeg_quality": 80 }
}
```

Without `project_id`, the photos come from the library, with the edits of the project they were added to last.

| Setting | Values | Default |
| --- | --- | --- |
| `output_format` | JPEG, TIFF, PNG, AVIF | JPEG |
| `raw_handling`, for pairs of RAW and JPEG | `raw` develops the RAW file, `developed` uses the JPEG of the camera | `developed` |
| `size_mode` | original or resize | original |
| `long_edge` | 32 to 50000, required for resize | – |
| `jpeg_quality`, also for AVIF | 10 to 100 | 90 |
| `contact_sheet_enabled` | true, false | false |
| `contact_sheet_format` | PDF, JPEG, TIFF | PDF |
| `include_location` | true, false | false |
| `include_edits` | true, false | true |
| `name_pattern` | Text with `{name}`, `{number}`, `{date}`, `{time}`, `{project}`, `{camera}` | – (names of the originals) |
| `first_number` | The first `{number}`, for clients that export photos one by one | 1 |
| `sharpening` | none, low, standard, high | none |
| `watermark` | `text`, `place` (a corner like `bottom-right`, or `center`), `size` and `opacity` (up to 1), `tone` (light, dark) | – |
| `max_file_kb`, for JPEG | 50 to 100000 | – |
| `print_pages` | See [Pages for printing](#pages-for-printing) | – |

`/docs` on a running server lists the exact spelling of the values.

## Pages for printing

With `print_pages`, the result is one PDF with 300 dpi instead of the photos. Format, size and contact sheet are ignored, and nothing about the place is in the file.

| Setting | Values | Default |
| --- | --- | --- |
| `paper` | A3, A4, A5, letter, 10x15, 13x18 (cm) | A4 |
| `landscape` | true, false | false |
| `per_page` | 1, 2, 4, 6, 9, 12, 20 | 1 |
| `margin`, `gap` | Millimetres, up to 30 and 20 | 10, 5 |
| `fill` | `true` fills the place and cuts the photo off | false |
| `turn` | Turns photos that use their place better that way | true |
| `caption` | none, name, title | none |

`services/print_pages.py` builds the pages. All photos are converted to sRGB, because a page has one colour space.

## How a job runs

1. The route checks that all photos belong to the user, stores the job and answers at once.
2. The job runs in the background in the API process. Exports, galleries, full-size views and automatically sized local imports share rendering capacity. The server counts processor slots and reserves estimated working memory before rendering. It gives visible photos priority and admits a waiting background photo after at most three consecutive priority turns. The job releases its database connection while it waits. See [rendering capacity](#rendering-capacity).
3. Rust decodes the original, applies the edits with the same renderer as the browser preview, sharpens for the output, adds the watermark, and encodes the result with the colour profile of the original. If a JPEG is larger than allowed, it is encoded again with a lower quality, down to 20. Rust does not write AVIF: Pillow makes it from an uncompressed TIFF.
4. exiftool writes date, camera data, copyright, title and keywords. The location is written only if requested.
5. One photo stays an image file. Several files, or a contact sheet, become an uncompressed ZIP. Pages for printing are a PDF, and step 4 is left out.

The font of the watermark (DejaVu Sans) has Latin, Greek and Cyrillic letters. Requests with other characters are refused.

A photo that cannot be rendered is left out, and the job names it. It fails only if no photo is left, or if a page or collage would have a gap. After a restart of the API, running jobs begin once more. One that is interrupted a second time fails.

The files are in `exports/` in the media folder and expire after `EXPORT_RETENTION_HOURS`. They are removed when the next export starts, not on a schedule.

## Rendering capacity

The [server limits](../../backend/app/resources.py) use the available cores and memory, including container limits. In each process the [render queue](../../backend/app/services/render_slots.py) budgets half this memory for working buffers and cached results together. A separate worker process has its own queue. An explicit import concurrency setting still determines how many imports can run.

- Full renders reserve at least 512 MiB. The estimates are 6 bytes per pixel for an ordinary photo, 16 for an adjusted photo and 32 for RAW development. An oversized request waits for the budget to clear. These are scheduling estimates. Format and pixel limits still apply in the decoder.
- Finished RGB photos and compressed JPEG regions together have up to one sixteenth of the memory, capped at 630 MB. Up to four finished photos and eight regions are kept. Compressed regions use at most 16 MiB within this allowance. Entries expire after a minute. Requests check the account and photo again before reading a cached result.
- A 1:1 view of a suitable JPEG over 60 MP can start from scanlines. For an unedited photo, if the requested area reaches the lower half and there is room for a full decode, the server prefers the full image. Reading the earlier rows already takes much of that time. After a partial decode, a second position can trigger a full render if the cache and queue have room. Other views use the regular renderer. The original, export path and the response sent to the browser keep their quality.

Run `python -m backend.tools.benchmark_zoom --rounds 3` from the repository root with the matching native module. The test makes a synthetic 99.5 MP image in a temporary directory, measures first access and movement in fresh processes, and checks that the JPEG responses match. It reports process peak memory on Linux. Network transfer, UI drawing and the initial preview are outside this measurement.

For the viewer measurement, inspect `performance.getEntriesByName('arciva.zoom.detail').at(-1)?.duration` in the browser developer tools after a zoom. The value in milliseconds starts at the last change that requested detail. It includes the settling delay, transfer, decode and the React commit. It ends before any guarantee of physical display. A move inside the available detail makes no request and leaves the previous measurement in place. Only the latest entry is retained. It has no photo or account identifiers and stays in the browser.
