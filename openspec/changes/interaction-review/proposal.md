## Why

A request can finish after a person changes a selection, starts a new draft or leaves a dialog. A delayed or partial result can hide work, apply the wrong choice or make a second action unsafe. Keyboard and touch users also need access to the same part of a magnified photo.

## What changes

- Trace route entries, overlays and control sites to the tasks in the [application review](../../../docs/design-system/review-2026-12-30.md).
- Distinguish missing data, archived work and a failed request. Retry only the failed part.
- Preserve submitted values and the next draft. Restrict Undo to known changes and protect a visitor’s identity, download permission and sharing decisions.
- Provide directional controls in magnified views, return focus when a pane or question closes and label the work area.
- Localise native phone messages and keep the lock action reachable at large text sizes.

## Impact

The changes use existing server replies and translations in English and German. No new storage or permissions are required. The review links the scenarios, controlled tests and browser evidence to the corresponding design rules. Native prompts and external services need separate verification.
