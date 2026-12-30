## Why

A tile waiting for a patch or colour table can hold up the open photo. A slider
can also leave an obsolete request waiting for the renderer. The page reads
every thumbnail into pixels and copies the pixels again on each adjustment.

## What Changes

- Prepare shared inputs before taking a turn on the renderer. Give the open
  photo priority and let waiting tiles advance during continuous changes.
- Drop obsolete requests and check the source, masks and tables again when a
  render starts.
- Let the worker retain unedited thumbnail pixels within the preview budget.

## Impact

The project editor uses the same worker on the web, desktop and phones. Photo
edits, originals, export formats and saving stay unchanged.
