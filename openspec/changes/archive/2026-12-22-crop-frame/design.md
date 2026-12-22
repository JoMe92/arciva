## Context

The renderer turns the photo around its centre, keeps the size, and then cuts out `rect`, given as fractions. If `rect` is missing, it uses a centred crop with `aspect_ratio`. Exports use the same Rust code.

## Decisions

**A mode with a draft.** Opening the mode copies the stored crop. Frame, ratio and angle change only the draft. Done stores it once, Cancel drops it. This gives one save and one undo step, and no intermediate renders on the server.

**The mode shows the uncropped photo.** The renderer applies all adjustments except the crop. The browser turns the picture with CSS, without scaling. The slider turns clockwise, the stored `rotation` counts counterclockwise. A position in the view is then the same fraction the renderer uses, and dragging needs no new render.

**The frame stays inside the turned photo.** The valid frames form a convex set. A drag therefore goes from the valid start towards the wanted frame and stops at the edge. If the angle changes, the frame shrinks towards the centre of the photo. The wanted frame is remembered, so it grows again when the angle goes back.

**Ratios follow the photo.** 4:3 on a portrait photo starts as 3:4. One button turns the frame. This replaces the horizontal and vertical switch.

**`aspect_ratio` is stored next to `rect`.** The renderer ignores it when a frame exists. It keeps the ratio locked when the crop is opened again.

**Batch.** Other photos of the same shape get the same frame. Photos of another shape get the angle and a centred crop with the same ratio, because a frame in fractions would have a different ratio there.

**Nothing cut off means no crop.** A full frame without rotation is stored as the default.

## Risks

- Older photos that were turned without a frame keep their smeared corners until the crop is opened and confirmed. Changing them silently would alter finished work.
