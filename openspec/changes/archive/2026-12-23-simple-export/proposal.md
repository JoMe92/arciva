# Export in two taps

## Why

The walkthrough on phones showed that the export starts with six blocks of settings, of which one or two are visible at a time, and only the top of the first one in landscape. Most exports need one decision: small to share, or full size. Several photos arrive on a phone as a ZIP archive, which the photo app of the phone cannot open. A single photo is downloaded and then offered for sharing, so it is saved twice. The choice "Use RAW original files" promises RAW files, but it chooses which file of a pair is developed.

## What Changes

- The export starts with the purpose: "To share", "Full size", "To edit further", and the own presets. The last choice is remembered.
- All settings are in a closed section below, in one compact form. Changing one switches to "Own settings".
- On phones and tablets, up to ten photos are handed to the share sheet as images, from where they can be saved to the photos of the device. There is no download before that.
- Own presets can be deleted.
- The choice for pairs of RAW and JPEG says what it does and only appears for pairs.
- The dialog keeps the focus and closes with Escape like the others.

## Impact

- Specs: `photo-export`
- Code: `ExportDialog`, `ExportSettingsForm` (new), `exportPresets`, `shared/api/exports`
