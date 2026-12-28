## Why

The chat could fill the whole screen. Then it was a dialog over a page nobody could see, and users did not know where their photos had gone. Between that and the narrow column there was nothing in between, and on phones and small desktops the chat lay over the page: its lower half, with the navigation, could not be reached while the chat was open.

The sign of the assistant was a star with four points. Other assistants use the same one, so it said "some AI" and not "Arciva".

## What Changes

- **No full screen.** The button, the dialog and Escape as a way back are gone.
- **Half of the screen.** A button at the same place gives the chat and the page a half each, and the width from before when it is pressed again. The device keeps it, like the width.
- **Nothing under the chat.** From 1024 px width the page is beside the chat, not only from 1280 px. On phones the page has the upper half with its navigation, and the chat the lower half. On screens lower than 500 px they are side by side.
- **Own sign.** The frame a camera shows around what it has found, with the subject as a dot. It marks the assistant and everything the AI suggests, as the star did.

## Impact

- Capabilities: chat-assistant
- Only the interface. No change of the API, the database or the settings
- `SparkIcon.tsx` is now `AiMark.tsx`

## Limits

- The desktop layout has to work in 512 px beside the chat, on a screen of 1024 px. Headers show icons there, and the panels of a project make way, as they did in half of 1280 px.
- While the keyboard of a phone is open, the chat moves up over the page, as before.
- On phones, "Show me" and "Open" of an explanation still close the chat: half of a phone is too little to follow a way through menus.

## Signs to choose from

![The focus frame, a lens and a bubble, each in the sizes of the interface](marks.svg)

The focus frame was chosen: it is still clear at 12 px, and it belongs to cameras. The lens reads as a ring there, and the bubble says "messages" and not "suggested by the AI".
