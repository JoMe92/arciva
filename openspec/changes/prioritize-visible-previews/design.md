## Zoom

The first request includes 5% on each side, rounded out to physical pixels.
For 1,920 × 1,080 in the centre of a photo at 100%, this is 2,112 × 1,188
instead of 2,688 × 1,512. The 1:1 scale and adjustments sent to the renderer
stay the same. A change of photo, adjustments, scale or visible size, or a jump
of a viewport or more starts again with the small border.

When the previous request came back within the 150 ms settling interval, a pan
can spend the previous 40% total reserve along the main axis of movement, 35%
ahead and 5% behind. On a limited connection or after a slow reply, use 20%
ahead and 5% on the other sides. For a diagonal pan use 20% in both directions
of travel. A device can supply a local loader with the same arguments and Blob
result. Its failure leaves the preview in place without contacting the server.

The regression test moves a 1,920 × 1,080 window over 11,520 × 8,640 pixels
at 100%, from x = 3,600 to 5,600 in 100 px steps. It waits for the region at
each step and checks coverage. The former 20% all round took six requests for
24,385,536 pixels. A flat 5% took 21 requests for 52,690,176 pixels. The
directional policy takes six for 16,765,056 on a limited connection and four
for 12,089,088 after fast replies. These are counts of requested pixels.
Compressed bytes and time to screen depend on the picture and device.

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

## What the tests measure

The history test visits 50,000 photos with distinct thumbnail and medium
addresses. Looking back, all 128 recent thumbnails still resolve to the right
file. Of all 50,000 pairs, the most recent 1,024 remain. These are hits in the
address history. The browser may already have evicted the files.

On a simulated 2 GiB device, four loaded 1,024 × 1,024 files with a density
corrected width of 256 px can start two explicit decodes at a time. The test
uses relative URLs and an absolute `currentSrc`. It also checks that a failure
frees capacity for a visible tile before one outside the screen.

For file selection, headless Chromium on the Pi rendered the production
`GridPicture` with square, 3:2 and 2:3 synthetic JPEGs. Each size used a canvas
with RGB values (3x, 7y, x XOR y) modulo 256 and JPEG quality 0.9. Each round
used fresh URLs and local responses. File dimensions and body sizes follow
`currentSrc`. The baseline was e7f276666. Real photos compress differently.

At 1.5× and 2×, nine tiles (246 px whole, 125 and 190 px cropped for each
shape) selected 279,499 bytes instead of 236,033. Both cropped 125 px tiles
with non-square photos needed a larger file. At 2× the landscape picture
needs 375 px across to cover the tile. The selection changed from 256 × 171
to 512 × 341. At 1× the same set fell from 160,186 to 127,805 bytes.

Two viewport profiles ran sequentially for 30 rounds each on each revision.
Times below are medians in milliseconds from rendering to the last explicit
decode and to the next animation frame that observed every tile ready.
Peak pixels count files inside concurrent calls to `decode()` across all runs.

| Viewport and tiles | Revision | JPEG bytes | Decode (ms) | Frame (ms) | Peak pixels |
| --- | --- | ---: | ---: | ---: | ---: |
| 1,440 × 900 at 1×, three whole 246 px | Before | 103,960 | 39.1 | 50.0 | 611,328 |
| | After | 28,113 | 45.8 | 50.0 | 153,088 |
| 390 × 900 at 3×, six cropped 125 and 190 px | Before | 207,920 | 82.1 | 87.9 | 1,222,656 |
| | After | 381,746 | 104.4 | 116.5 | 2,272,256 |

The desktop tiles use 73% fewer bytes at the same frame time. At 3× all
three 125 px tiles still select the 512 px variant. The extra bytes and
longer wait on the phone profile buy detail for two large crops. Filling a
190 px square with a 3:2 photo at 3× needs 855 × 570 pixels. The old
512 × 341 file covered only 60% of the required width. The new choice is
1,024 × 683, with the dimensions reversed for portrait. Budget tests use
mock device properties. These timings on a shared Pi with local responses
and no GPU do not establish device performance, screen presentation time
or total decoder memory.
