# ADR-0020. Read large photographs by region and share rendering capacity

**Status** Proposed

## Context

The same photo can be in a gallery export, a comparison and an editor. Each request can require far more memory while rendering than the retained RGB pixels. In a 100% view the reader might inspect a single eye, or move across the entire photo.

## Decision

Use the existing region endpoint and normalise the visible rectangle in finished-photo coordinates. The native decoder may read only the required part of a large JPEG when the orientation, colour, scaling and adjustments are supported. It uses the same sampling and output as the full renderer. Other photos and edits go to the full renderer.

Keep recent responses in a bounded memory cache. Include the account, source, source version, edits, orientation and requested rectangle in the key. For one versioned original per process, retain a rolling window of decoded rows for ten idle seconds. Horizontal movement reuses these pixels. Forward movement can resume the decoder. A backward miss restarts it. Defer speculative full renders until repeated restarts make them useful and there is room for another visible request. Drop reusable data under memory pressure. Discard cached images after inactivity.

In each process, reserve worker capacity and estimated working memory together. Callers on the event loop wait asynchronously. Export threads keep their order and get turns between bursts of interactive work. A disconnected viewer can abandon a pending request. Running native code holds its reservation until it returns.

## Alternatives

- Preparing a lossless image pyramid for every original makes opening a prepared region fast. The synthetic 99.5 MP photo needed 211 MB of extra disk space. This cost scales with the entire library.
- Always keeping full-size images makes movement fast once they are ready. It also makes one brief inspection pay for every pixel.
- Always decoding regions repeats the work of reading JPEG scanlines when the viewer moves.

## Consequences

The [capacity rules and measurement command](../../backend/export-service.md#rendering-capacity) apply without a new setting. With a separate worker, split the allowance conservatively between the worker and the API process. A single difficult photo can exceed the estimate. Decoder safety limits and original-file access checks still apply. New adjustments need equivalence tests before they can use the shortcut.
