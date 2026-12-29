## From a gesture to pixels

The same hook places server and phone regions. Both viewers pass `fetchPhonePart` for a photo only on the phone. The local loader accepts no adjustments. A crop, a render in progress or an edited preview keeps the existing picture. Mobile data restrictions still apply to server requests.

Android intercepts `GET /_phone/library/region/{id}?part=x,y,width,height,photo_width` on the current app origin. The first four numbers are fractions of the upright image. The last is the requested width of the whole photo in screen pixels. The response is a JPEG with `Cache-Control: no-store`. No file name, path or URI is accepted from the page. A current row in the active library, a matching MediaStore entry and read access are required before and after the read.

A baseline JPEG of at most 64 MiB can be opened by file descriptor. Progressive scans can need buffers for the entire image. Map upright edges back through EXIF and sample in powers of two before decoding. Both the decoded and displayed rectangle are limited to 4,194,304 pixels and 8,192 per edge. Each ARGB bitmap therefore uses at most 16 MiB for pixels. Codec memory, compressed data and the WebView are additional. Recycle the decoder and bitmaps before returning the bytes. A new request for the same photo supersedes older work, and leaving the app cancels pending regions. A codec call already underway can finish.

## Verification

Use generated colours in all eight EXIF orientations. Check focus at 100 %, a pan, changing photos, a crop and a slider while a request is pending. On a low-memory phone, repeat with 24, 45 and 100 MP sources and check peak and retained memory after backgrounding. Device performance and colour comparisons still require hardware.
