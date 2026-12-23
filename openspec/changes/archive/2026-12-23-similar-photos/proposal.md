## Why
People take several shots of a scene and keep them all, because comparing them is work. Identical files are already recognised during the import, but nothing helps with shots that are nearly the same. The walkthrough also showed rows without content in the photo info ("Unrated", "None", "—").

## What Changes
- A page "Similar photos", reached from the library, shows groups of photos that show nearly the same and suggests one to keep.
- A large view steps through the shots of a group at the same magnification.
- "Keep only the best" marks the others; marked photos go to the trash together, with undo.
- The photo info lists rating, color label and choice only if there is one.

## Capabilities
### Modified Capabilities
- `photo-library`: similar photos.
- `photo-details`: no rows without content.

## Impact
`native/src/similar.rs`, `backend/app/services/similar.py`, `GET /v1/image-hub/similar`, `Similar.tsx`, `SimilarViewer.tsx`, `InspectorPanel.tsx`.
