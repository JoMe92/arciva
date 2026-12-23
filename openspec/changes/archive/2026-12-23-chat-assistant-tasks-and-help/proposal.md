## Why
Sorting 45 photos took 55 steps, because the assistant read each photo on its own. It could not say where a function is, and some parts of Arciva were out of its reach.

## What Changes
- Lists of photos carry what the photos show and how good they are, in one short line each.
- One call sorts photos into many projects. Many photos are looked at in one picture.
- A guide explains the application, opens the page and highlights what to press.
- New: cover, stacked pairs, removing looks, contact sheet, pages, colors, describing older photos.
- The chat has its own model, `CLAUDE_CHAT_MODEL`.

## Capabilities
### Modified Capabilities
- `chat-assistant`: whole tasks, help, low use of the plan.

## Impact
`backend/app/services/{agent,agent_tools,assistants,contact_sheet,guide}.py`, `/v1/ai/notes`, filter `only` and `best_first` of `/v1/image-hub/assets`, `frontend/src/features/agent`.
