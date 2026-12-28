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

- The corners form a convex shape, clockwise. The server refuses all others.
- When the photo is turned, the server turns corners and lines too: vertical becomes horizontal, and `aspect` gets the other sign.
- Corners work before the sliders `vertical` and `horizontal`, which stay under "By hand".
- Lines are saved in fractions of the upright photo, before the perspective and after the lens.
- The corners are calculated in one place, in the crate, as a function for WASM and for the server.
- The crate also says which part of the result is covered by the photo. The interface keeps the crop inside of it when the perspective changes. A saved photo is never cropped anew by itself.

## Grain

```jsonc
"grain": {
  "amount": 0.4,
  "size": "fine" | "medium" | "coarse",   // the simple grain, as before
  // New. With a profile, `size` is ignored.
  "profile": "bw-classic-400",
  "scale": 1.0,        // 0.5 to 2, times the size of the profile
  "roughness": 0.5,    // 0 to 1
  "format": "small" | "medium" | "large",  // the film: 35 mm, 6×7 and 4×5
  "color": 0.0,        // 0 gray to 1 independent colors
  "shadows": 1.0, "midtones": 1.0, "highlights": 1.0,  // 0 to 1
  "seed": 12345        // a whole number from 0 to 2^32 - 1
}
```

Profiles: `bw-fine-50`, `bw-classic-400`, `bw-modern-100`, `bw-modern-400`, `bw-pushed-1600`, `bw-pushed-3200`, `neg-portrait-160`, `neg-portrait-400`, `neg-everyday-200`, `neg-lowlight-800`, `slide-50`, `slide-100`, `cine-50d`, `cine-250d`, `cine-500t`, `cine-super16`, `cine-super8`.

- The size belongs to the uncropped photo: its long side is that of the film. So preview, zoomed part and export show the same grain, and a crop makes it larger, as with film.
- A picture that is too small for the grain shows less of it, as if the large one was made smaller, and not coarser grain.
- Where a photo gets which grain depends on `seed`, which the interface sets once for each photo. Saved looks have none, and photos that get edits of another one keep their own.
- Only `amount` and `size` are always there. The server does not fill in the other fields, so the renderer has to know their standard.

## Black and white

```jsonc
"blackWhite": {
  "enabled": true, "red": 0, …, "magenta": 0,
  // New. What the other side has waits here. The renderer ignores it.
  "aside": {
    "saturation": 0.3, "vibrance": 0, "hsl": { … }, "pointColors": [ … ],  // while it is gray
    "colorGrading": { … }, "splitToning": { … }  // on both sides: the toning of the other one
  }
}
```

- The renderer applies saturation, vibrance, HSL and point colors before the conversion, so they would change the grays although their tools are hidden. The interface moves them here and back, in `edits/colorOrGray.ts`. The assistant does the same when it switches black and white off. Toning and color grading are the same tool for the renderer, so they change places in both directions.
- Photos that have both without `aside` stay as they are.
- `aside` is the same on layers and in looks. It has no strength.

## Look

```jsonc
"look": {
  "id": "uuid or name of a built-in one", "name": "Evening",  // only to show which one it is
  "strength": 0.8,          // 0 to 1
  "adjustments": { … },     // those of a layer, and lut, grain and vignette
  "profiles": {             // only if the look set a camera profile in Develop
    "set": { "profile": "velvia" }, "before": { }    // each like `profile` and `ownProfile`
  }
}
```

- A copy of the values, so that a photo does not change when the look is edited or deleted.
- It works after the user's own light and color and before the layers. Its result is mixed with the picture before it by `strength`.
- `grain` and `vignette` of the look run where those of the photo run, with their amount multiplied by `strength`. If the user has set their own, these count and not those of the look. The table of the look runs before the one of the user.
- `null` or a missing `look` in a request are different, see below.
- A camera profile cannot be mixed in. A look with one sets it in Develop, and says so. `profiles` notes both, so that the one before comes back with the end of the look. If the profile is not `set` any more, the user chose another one, which stays.
- Looks that were saved so far are applied as a step without being converted. Photos that got a look earlier keep their sliders.
- Older looks can have layers for the whole photo or with a gradient. These cannot be part of a step: they are added to the layers of the photo with `preset: "look"`, always at full strength, and leave together with the look.
- A photo whose sliders already have all values of the look gives them to the step: these sliders go back to neutral and the strength is 100 %. Otherwise they would count twice. This does not happen if a single value differs. For a look that was saved over another one, only its `own` part is compared.
- The noise reduction and the removal of colored fringes of older looks are left out: they belong to the photo that the look was made from.
- If a look has grain, the interface gives the copy in the photo a `seed`, as it does for the grain of the photo.
- `category` of a look is `color`, `bw` or `film`, or the name of a group of the user. An empty one is sorted by its values: black and white, otherwise color.

### Older pages

A page from before these formats sends edits without them. If a request to save edits has no `look`, the server therefore keeps `look`, `geometry.corners`, `geometry.guides` and all new fields of `grain`. A page that knows them always sends `look`, with `null` for none. `saveManyEdits` does this by itself.

## Saved looks and templates

- `looks` gets `category` (text, up to 40, may be empty). `PATCH /v1/looks/{id}` changes name, category and adjustments.
- `PUT` and `PATCH /v1/looks` take `over`: the look that the photo has over `adjustments`, in the format above. The server makes a single look of both (`services/looks.py`). The own values stay. The colors of the look below them, with its strength, become a lookup table, which the renderer applies after them. If the tools of both follow each other anyway, no table is needed. Amounts of clarity, texture, dehaze and sharpness are added, because no table can hold them. Such a table is not in the list of the user, and is deleted when no edits need it.
- `looks` gets `own` (JSON, may be empty): the part of such a look that came from the sliders of its photo. `GET` returns it.
- `layer_presets`: account, name (unique for the account), settings, position. `GET`, `POST`, `PATCH`, `DELETE` under `/v1/layer-presets`. A `position` in `PATCH` moves a template to this place. At most 200 for each account.

```jsonc
{
  "name": "Darken sky",
  "opacity": 1.0,
  "adjustments": { … },      // those of a layer
  "start": "brush" | "linear" | "radial" | "object" | "background" | "luma" | "color" | "whole",
  "mask": [ … ],             // only parts that fit any photo: linear, radial, luma, color
  "brush": { "size": 0.1, "hardness": 0.0, "flow": 0.15 },
  // Several layers instead of one, the lowest first, each with a name and the values above.
  "group": [ { "name": "Darken", … }, { "name": "Lighten", … } ]
}
```

- A layer may have `preset` (text, up to 40): from which template it is. Dodge & Burn finds its two layers by `dodge` and `burn`.
- Painted parts and found objects are never saved in a template.

## Who works where

To work at the same time, each file has one owner while the packages are built: the panel and the state of the edits are split into one file for each tool first.
