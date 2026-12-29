## Zoom

The first request includes 5% on each side, rounded out to physical pixels.
For 1,920 × 1,080 in the centre of a photo at 100%, this is 2,112 × 1,188
instead of 2,688 × 1,512. The 1:1 scale and adjustments sent to the renderer
stay the same. A change of photo, adjustments, scale or visible size, or a jump
of a viewport or more starts again with the small border.

When the previous request came back within the 150 ms settling interval, a pan
can spend the previous 40% total reserve along the main axis of movement, 35%
ahead and 5% behind. Across that axis the small border is enough. A busy server,
a limited connection or a data saving request keeps the border small. A device
can supply a local loader with the same arguments and Blob result. Its failure
leaves the preview in place and never causes a request to the server.

## Grid

Width descriptors follow the upright image, limited on the long edge and rounded
as in the native renderer. If dimensions are still unknown, the long edges are
the estimates. The effective width accounts for the part of a picture outside a
tile and the empty sides of a picture shown whole. Only the medium file keeps
the existing allowance of 600 displayed pixels per 512 file pixels.

Grid transfers retain the HTTP limits of 8 or 24, with at most a quarter of the
slots used by the reserve. A fast scroll suspends new work. The queue checks
tile positions again when capacity returns. It uses the grid bounds and
direction, and a scroll can promote a waiting tile even without a React render.
The open preview has high fetch priority. Its own thumbnail can load with it.
Only once loaded does it prepare up to two neighbours at low priority.

The queue budgets explicit grid decodes by the width of the selected file and
the aspect ratio reported by the browser. At most 2 or 8 million pixels
(about 8 or 32 MiB at four bytes per pixel) can decode together. Prefer the
smaller budget with up to 4 GiB of reported memory, or up to four cores if
memory is unknown. A larger file gets a turn alone. A lost event times out.
This bounds work scheduled by the app. Browser caches, implicit decodes and
GPU allocations are outside this budget.

Keep up to 2,048 recent address entries across grids and viewers per session.
A load refreshes the entry, including when returning from another view.
Each account gets a fresh history. A late completion retains only its old
history. Versioned source addresses also separate rotations of the same photo.
