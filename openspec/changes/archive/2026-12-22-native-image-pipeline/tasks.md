## 1. Chroma Lab
- [x] 1.1 Parallel native export with matching clarity radius and pixel centres
- [x] 1.2 Correct crop on GPU backends and accept `aspect_ratio`
- [x] 1.3 Release and update the frontend package

## 2. Native module
- [x] 2.1 `process_photo` with orientation, ICC profile, fingerprint and derivatives
- [x] 2.2 `render_photo` with edits and resize
- [x] 2.3 Build in CI and Docker, document local setup

## 3. Backend
- [x] 3.1 Use the module in the import worker and drop the Pillow path
- [x] 3.2 2048 px preview, fallback order, background job for existing photos
- [x] 3.3 Exports with edits and developed RAW files
- [x] 3.4 Store flips and crop rectangles
- [x] 3.5 Versioned, cacheable image responses
- [x] 3.6 WAL mode and throttled session writes
- [x] 3.7 Direct links, compression, tracing only when configured

## 4. Frontend
- [x] 4.1 Preview with thumbnail placeholder and preloaded neighbours
- [x] 4.2 Load pages on demand

## 5. Verification
- [x] 5.1 Backend tests for the scenarios, browser walkthrough for the rest
- [x] 5.2 Repeat the measured walkthrough and compare
