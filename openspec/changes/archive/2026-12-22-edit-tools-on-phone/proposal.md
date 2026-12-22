## Why

A walkthrough of v0.3.0 at 360×640, 390×844 and 844×390 shows that every screen fits and every menu is reachable, with one weak spot: the Edit tab. Ten groups of controls are stacked in one long list. Next to the photo there is room for one and a half of them on a small phone, so the first exposure slider is already below the fold and Geometry is about ten screens away. Nothing tells which groups contain changes.

In the export dialog the label "Output format" touches its select box on a 360 px wide phone.

## What Changes

- On a phone the Edit tab shows a bar with all tools above the controls and only the controls of the chosen tool.
- A dot marks the tools that change the photo.
- Undo and redo stay visible next to the bar.
- Messages about rendering and saving no longer move the controls while a slider is dragged.
- The export dialog keeps a gap between the label and its field.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `mobile-photo-workflow`: reaching the adjustment tools.

## Impact

- Frontend only: Quick Fix panel and export dialog. The desktop layout does not change.
