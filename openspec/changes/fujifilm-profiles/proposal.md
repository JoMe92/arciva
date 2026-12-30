# Improve seven Fujifilm film simulations

## Why

The current ASTIA profile lightens shadows that the camera darkens.
For several other simulations there are too few independent RAW examples
to measure a separate curve and colour response.

## What changes

- Use the differences between PROVIA and seven simulations measured on
  a Fujifilm X-T4. Credit LightCraft and the people behind the measurements
  and include the MIT notice wherever the derived tables ship.
- Develop the photo with Arciva's existing PROVIA profile and apply the
  differences in encoded sRGB. Keep white balance and calibration first.
- Give these versions new IDs. Keep saved versions available to the editor
  and renderer. Mark the new profiles as approximations across models.
- Check the generated data against a different camera model. Keep Classic
  Chrome as it is because a RAW comparison gave mixed results.

## Scope

The camera-profiles specification, native development, the profile catalogue,
selection and import by name change together. No migration of saved edits,
new runtime dependency, network access or connected camera is needed.
