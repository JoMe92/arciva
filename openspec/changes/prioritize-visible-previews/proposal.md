## Why

A first zoom currently requests almost twice as many pixels as are visible.
The grid advertises a 512 px file as 600 px wide even in portrait orientation.
When many files arrive together their decodes can overlap without a limit.
A long session also retains every address seen along the way.

## What Changes

- Ask for a small border at first, and more in the direction of a pan when
  the connection permits. Keep the same resolution and preview underneath.
- Use the actual widths of the grid files and account for how the photo fits.
- Give the open photo and visible tiles priority over nearby photos.
  Budget decodes separately from network requests, and bound recent addresses
  for the current account.

## Impact

The shared web views on phones and desktops change. The photo-grid and
photo-derivatives specifications gain scenarios. The region API, renderer,
edits and stored files stay as they are.
