# Rendering an edited photo

The [project editor](../../frontend/src/features/workspace/worker/useQuickFixRenderer.ts)
uses one Quick Fix worker on the web, desktop and phones. The same worker
renders the open photo, masks, grid and filmstrip. Film grain samples still
have their own worker.

## When a slider moves

The latest position replaces a waiting preview for the same view. If the
renderer is already calculating a frame, that frame may appear while the
slider moves. The latest waiting position then follows. After 350 ms at rest
or on release, the editor asks for full preview quality. Leaving the photo
cancels the request, including a change to another version at the same ID.

## Preparing files

The [client](../../frontend/src/features/workspace/worker/client.ts) can
prepare up to five jobs, including at most three background jobs. Up to four
files can load and decode at once, with at most three in the background.
Requests for the same file share the work until its last user leaves or the
worker takes ownership. The same masks and tables can be used again.

The renderer takes one ready job at a time. An open photo goes first. After
three such turns with a tile waiting, the oldest ready background job gets a
turn. When a job starts it checks which photo, masks and tables the worker
still has. If another turn replaced one, the job lets go of the renderer
before fetching that input again.

## Who owns the pixels

A [thumbnail](../../frontend/src/features/workspace/worker/thumbSource.ts)
is identified by account, versioned address, colour conversion and requested
size. The first render transfers the bitmap. The worker scales it, closes the
bitmap and retains the unedited pixels under a unique ID. Further renders
send the ID and edits. The page retains the finished image for its tile.

The [preview cache](../../frontend/src/features/workspace/worker/previewMemory.ts)
charges both sets of pixels to one budget. Eviction releases the original
after the last pending render. While loading, a bitmap may still have the
dimensions of its file. The budget covers retained pixels, excluding memory
used by the decoder, WASM and the graphics driver. Callers supplying their
own ImageData keep their buffers, so these still need a copy.

## Checking responsiveness

In the browser performance panel, throttle the network and open an edited
photo while the filmstrip loads masks. Drag exposure through several
positions, release and switch photos. Check that the open photo follows,
ends at full quality and never displays the previous photo. Repeat in a
phone layout. Inspect main-thread tasks over 50 ms separately from worker
time. The [worker tests](../../frontend/src/features/workspace/worker/__tests__)
check ordering and ownership with synthetic data. They do not measure display
latency on a device.
