# Design

Formats that the renderer, the server and the interface share. Each of them is optional. **Without it, every pixel is the same as before**, and tests compare this with checksums or stored pictures.

The formats are the JSON of `QuickFixAdjustments`. Unknown fields must not break an older reader.

## Perspective

```jsonc
"geometry": {
  "vertical": 0, "horizontal": 0, "flipVertical": false, "flipHorizontal": false,
  // New. The four places of the upright photo that become the corners of the result:
  // top left, top right, bottom right, bottom left. Fractions, may be outside 0 to 1.
  "corners": [[0, 0], [1, 0], [1, 1], [0, 1]],
  // New. How the corners were found, so that they can be changed. The renderer ignores it.
  "guides": {
    "mode": "vertical" | "horizontal" | "both" | "auto",
    "lines": [{ "from": [0.1, 0.2], "to": [0.1, 0.9], "direction": "vertical" }],  // up to 4
    "strength": 1.0,   // 0 to 1.2, 1 is straight
    "aspect": 0.0      // -1 to 1
  }
}
```

- The corners form a convex shape and run clockwise. Anything else is refused.
- They belong to the photo before it is flipped. The order is: lens, corners, flips, the sliders `vertical` and `horizontal` (they stay under "By hand"), rotation, crop.
- Turning a photo by 90° turns corners and lines with it, and changes the sign of `aspect`.
- Two lines at least give corners. If they give none, the last corners stay.
- Lines are saved in fractions of the upright photo, before the perspective and after the lens.
- The corners are calculated in one place, in the crate, as a function for WASM and for the server.
- The crate also says which part of the result is covered by the photo. The interface keeps the crop inside of it when the perspective changes, and always starts from the crop of the user, not from its own last answer. A saved photo is never cropped anew by itself.

## Grain

```jsonc
"grain": {
  "amount": 0.4,
  "size": "fine" | "medium" | "coarse",   // the simple grain, as before
  // New. With a profile, `size` is ignored and may be missing.
  "profile": "bw-classic-400",
  "scale": 1.0,        // 0.5 to 2, times the size of the profile
  "roughness": 0.5,    // 0 to 1
  "format": "small" | "medium" | "large",  // the film: 35 mm, 6×7 and 4×5
  "color": 0.0,        // 0 gray to 1 independent colors; without it, the share of the film counts
  "shadows": 1.0, "midtones": 1.0, "highlights": 1.0,  // 0 to 1
  "seed": 0            // 0 to 4294967295
}
```

Profiles: `bw-fine-50`, `bw-classic-400`, `bw-modern-100`, `bw-modern-400`, `bw-pushed-1600`, `bw-pushed-3200`, `neg-portrait-160`, `neg-portrait-400`, `neg-everyday-200`, `neg-lowlight-800`, `slide-50`, `slide-100`, `cine-50d`, `cine-250d`, `cine-500t`, `cine-super16`, `cine-super8`.

- The size belongs to the uncropped photo: its long side is that of the film. So preview, zoomed part and export show the same grain, and a crop makes it larger, as with film.
- A picture that is too small for the grain shows less of it, as if the large one was made smaller, and not coarser grain.
- Where a photo gets which grain depends on `seed`, which the interface sets once for each photo. It is not a difference when edits are compared, and a saved look has none.
- `format` means nothing for `cine-super8` and `cine-super16`: the interface hides it.
- For a sample that is cut out of a photo, the renderer takes the size of the whole one in `grain.photo`. It is never saved.

## Look

```jsonc
"look": {
  "id": "uuid or name of a built-in one", "name": "Evening",  // only to show which one it is
  "strength": 0.8,          // 0 to 1
  "adjustments": { … },     // those of a layer, and lut, grain and vignette
  // Only for a look with a camera profile. `before` comes back when the look leaves,
  // unless the user chose another profile since.
  "profiles": { "set": { "profile": "…" }, "before": { "profile": "…" } }
}
```

- A copy of the values, so that a photo does not change when the look is edited or deleted.
- It works after the user's own light and color and before the layers. Its result is mixed with the picture before it by `strength`.
- `grain` and `vignette` of the look run where those of the photo run, with their amount multiplied by `strength`. If the photo has its own, these count and not those of the look, also with an amount of 0. The interface leaves them out to get those of the look. The table of the look runs before the one of the user.
- A camera profile cannot be mixed in. A look with one sets it in Develop, and says so.
- The interface always sends `look`, with `null` for none. A missing `look` comes from an older page, and the server keeps the one that is saved.
- If the edits of a photo equal those of a look, applying it moves them into the step, so that they do not count twice.
- Layers of older looks get `preset: "look"`, and leave together with it.
- Looks that were saved so far are applied as a step without being converted. Photos that got a look earlier keep their sliders.

## Saved looks and templates

- `looks` gets `category` (text, up to 40, may be empty). `PATCH /v1/looks/{id}` changes name, category and adjustments. Built-in ones use `color`, `bw` and `film`, users their own text.
- Saving a look from a photo that has one: `over` is the present step, and the server makes one look of both. `own` is what the photo had in its own sliders then; it is answered, and can be sent to bring back a look that was deleted.
- `layer_presets`: account, name (unique for the account), settings, position. `GET`, `POST`, `PATCH`, `DELETE` under `/v1/layer-presets`; `PATCH` also takes `position`. A name that is taken gives 409, and an account can have 200.

```jsonc
{
  "name": "Darken sky",
  "opacity": 1.0,
  "adjustments": { … },      // those of a layer
  "start": "brush" | "linear" | "radial" | "object" | "background" | "luma" | "color" | "whole",
  "mask": [ … ],             // only parts that fit any photo: linear, radial, luma, color
  "brush": { "size": 0.1, "hardness": 0.0, "flow": 0.15 }
}
```

- A template of several layers has `group`, a list of 2 to 16 layers, each with the fields above.
- Soft hyphens are not stored in names, and names count as the same without regard to capital letters.
- A layer may have `preset` (text, up to 40): from which template it is. Dodge & Burn finds its two layers by `dodge` and `burn`.
- Painted parts and found objects are never saved in a template. The server leaves them out, and the interface says so before saving.

## Black and white

`blackWhite.aside` keeps the values of the side that is not shown (saturation, vibrance, HSL, point color, grading or toning). It changes no pixel, and switching brings them back.

## Who works where

To work at the same time, each file has one owner while the packages are built: the panel and the state of the edits are split into one file for each tool first.
