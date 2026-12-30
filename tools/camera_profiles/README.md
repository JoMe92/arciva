# Camera profiles

`build.py` measures the base profiles in [profiles.json](../../native/src/profiles.json)
from RAW files and their embedded JPEGs. Keep the original values and IDs when
adding a new rendering. Saved edits, looks and exports depend on them.

## Fujifilm film simulations

Arciva uses [LightCraft](https://github.com/storytold/lightcraft) data under
the MIT license. Thanks to the ArtCraft Team and the LightCraft contributors,
to [@JackalCOB](https://github.com/JackalCOB/fuji-look-charts) for the X-T4
measurements and to Paul Pound for the X-T5 profiles used for comparison.
See the [upstream attribution](https://github.com/storytold/lightcraft/blob/30f5707c8f7067c697d347fcc22b85cd462fee09/assets/ATTRIBUTION.md#L36-L37)
and [full notice shipped with Arciva](../../native/src/LightCraft-LICENSE.txt).

[LightCraft's measurements](https://github.com/storytold/lightcraft/blob/30f5707c8f7067c697d347fcc22b85cd462fee09/docs/camera-preview-colour.md)
relate input colours to the output of the camera processor for several simulations.
The X-T4 data come from synthetic charts. The X-T5 model was fitted to conversions
of 62 photos and is kept out of generation. Arciva needs no additional software
or network connection to develop photos with these tables.

### Reproduce the data

Run from the root with Python and NumPy installed. Use the first command for
the offline tests. The second downloads both JSON files at a pinned revision,
verifies their SHA-256 digests, regenerates the corrections in memory, compares
every byte and reports the X-T5 comparison. The third rewrites the binary from
the X-T4 file alone. Both commands that read source data accept
`--source-dir PATH` for local copies named `X-T4.json` and `X-T5.json`.

```sh
python -m unittest tools.camera_profiles.test_lightcraft
python tools/camera_profiles/lightcraft.py --check
python tools/camera_profiles/lightcraft.py --generate
```

Rebuild the native module after regeneration. Keep the notice in the native
module, Docker image and desktop distribution when updating the data.

### How the colours are calculated

1. For each interior point of a 17 × 17 × 17 encoded sRGB cube, find the
   corresponding input in the X-T4 PROVIA table. The input coordinates are
   CIELAB. The output is encoded Adobe RGB. Convert to sRGB before comparing.
2. Keep inputs within the camera range that reproduce each PROVIA channel
   within 0.25 of an 8-bit step. At the pinned revision 3,095 of the 4,913
   points meet these conditions. A clipped channel can correspond to many
   different inputs, so the outside faces are excluded from inversion.
3. Evaluate the other simulations at the same inputs and subtract PROVIA.
   Extend the differences into unsupported regions by averaging neighbours
   for 32 passes. Join the ends of the grey ramp linearly to black and white.
4. Save the seven cubes in [fuji.bin](../../native/src/fuji.bin) in the order
   given by `LOOKS`. Each node contains three signed little-endian 16-bit
   differences scaled by 32,767. Blue changes fastest among the axes.
5. The [native renderer](../../native/src/profile.rs) combines the calibrated
   Arciva PROVIA grid with the trilinearly interpolated differences in sRGB.
   It caches one 57 × 57 × 57 grid per profile version and calibration. Both
   preview and export sample that grid with tetrahedral interpolation.

### What the comparison measures

The check starts with 6,000 synthetic PROVIA colours, half with reduced
saturation. It finds matching inputs to Arciva's base PROVIA profile and
the X-T5 PROVIA model. It discards unreliable inversions and clipped target
colours. It then compares each original profile and the new table at the
same starting colour against the corresponding X-T5 simulation. The check
fails unless both the median and the 95th percentile improve for every look.

Distances are Euclidean in OKLab multiplied by 100. Lower is closer. This
measures relative colour transfer between models. It cannot establish absolute
RAW colour accuracy for another camera.

| Simulation | Colours | Median v1 | Median v2 | 95th percentile v1 | 95th percentile v2 |
| --- | ---: | ---: | ---: | ---: | ---: |
| ASTIA | 5,138 | 2.034 | 0.161 | 6.114 | 1.777 |
| Velvia | 4,845 | 1.136 | 0.277 | 3.278 | 2.636 |
| PRO Neg. Hi | 5,213 | 0.861 | 0.203 | 3.410 | 1.291 |
| PRO Neg. Std | 5,213 | 2.392 | 0.112 | 5.461 | 1.005 |
| ETERNA | 5,213 | 2.299 | 0.207 | 4.905 | 1.455 |
| Classic Neg. | 5,211 | 3.289 | 0.324 | 6.313 | 2.371 |
| ETERNA Bleach Bypass | 5,213 | 1.591 | 0.287 | 3.672 | 2.484 |

### A separate check through the native renderer

The [X-E3](https://www.cameralabs.com/fujifilm-xe3-review/) and
[X-T20](https://www.cameralabs.com/fujifilm-xt20-review/) comparisons by
Gordon Laing at Camera Labs show one scene each in several simulations.
For each scene we took the mean colours of low-variation 8 × 8 pixel blocks
away from black and white. We inverted Arciva PROVIA with `linear_input`,
divided the result by two to allow for Arciva's default one-stop exposure,
and rounded to 16-bit linear Rec.2020. We passed the same pixels through
`LinearPhoto.from_pixels` and `finish(deep=True)` with both profile IDs.

| Scene | Blocks | Simulation | Median v1 | Median v2 |
| --- | ---: | --- | ---: | ---: |
| X-E3 | 3,364 | ASTIA | 3.91 | 0.68 |
| X-E3 | 3,364 | Velvia | 1.17 | 0.66 |
| X-T20 | 2,411 | ASTIA | 3.93 | 0.67 |
| X-T20 | 2,411 | Velvia | 0.91 | 0.71 |

These are approximate results for the published JPEGs. Compression can
change the set of blocks, and the camera settings for each rendition are
unknown. The inputs were reconstructed from PROVIA. A test with untouched
RAW files and matching camera JPEGs is still needed for the X-E3.

Classic Chrome keeps its original rendering. In an exploratory comparison with
one [X-T2 RAW](https://rawdb.dnglab.org/api/sets/Fujifilm/X-T2) (sample 865)
the proposed correction reduced the 95th percentile but increased the median
error. Before changing that profile, check neutral camera settings and hold
out entire scenes, including exposure brackets and bursts of the same view.
