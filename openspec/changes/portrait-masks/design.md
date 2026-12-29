# Choosing masks for portraits

[Lightroom's people masks](https://helpx.adobe.com/lightroom/desktop/edit-photos/masking.html)
let photographers choose a person, then refine particular areas. In Arciva the
entry is a tab in New layer beside Tools and Templates. Remembering this tab
would start an expensive search for every new layer, so reopening returns to
the last manual tab. A close-up helps check the eyes and lips before committing.

## Models and trade-offs

- [SAM 2](https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX)
  takes prompts. The current click tool remains useful for corrections. A grid
  of clicks would still leave us to name the results and distinguish nested areas.
- [BiSeNet face parsing](https://github.com/yakhyo/face-parsing) provides dense
  facial labels. Its input is a face crop, which can cut off clothing.
- Use the existing YuNet detector to find face boxes and level each crop.
  [MediaPipe Face Landmarker](https://huggingface.co/senty-au/face_landmarks_detector-ONNX)
  gives 478 points. Use the eyelid, brow and lip contours, leaving out the mouth
  interior, and cut these regions out of facial skin. Discard landmarks immediately.
- [MediaPipe Selfie Multiclass](https://huggingface.co/senty-au/selfie_multiclass_256x256-ONNX)
  gives face, hair and clothing labels on a 256-pixel grid. Use square views on
  wide photos and fill any gaps from the whole photo. The native mask filter
  follows edges in the preview. The model labels categories across all people.
  Splitting them by proximity to faces and estimated torso positions can miss
  where people overlap. The overlay and manual brush let the photographer check
  and correct those edges.

The two MediaPipe ONNX files use the existing on-demand download, revision and
checksum checks, CPU inference queue and idle release. The detector never looks
up a person's identity. Limit the long edge to 1280 and process at most six faces
on the server so a group photo fits on a Raspberry Pi. This also keeps local-only
phone photos on the phone. The existing editor saves confirmed image masks and
applies all the new layers together. Existing cleanup covers unreferenced uploads
if an upload fails partway through.
