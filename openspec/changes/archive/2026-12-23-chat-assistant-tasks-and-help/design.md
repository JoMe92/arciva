## Decisions
- **Descriptions instead of pictures.** The analysis at import has paid for looking at each photo already.
- **Fewer tools with short schemas.** 22 instead of 27. Every request pays for their descriptions; a test limits their size.
- **Numbers instead of ids.** A UUID costs about as much as the whole line about a photo.
- **Prompt cache of five minutes.** Requests come in bursts. Keeping what was read for an hour costs twice the input price.
- **Sonnet for the chat.** In 14 requests it did as well as Opus for about half the cost. Haiku cost a small part of that, but translated names of controls and chose the best photos without looking.
- **Names of controls instead of marks in the page.** The pointer finds controls by the names a screen reader uses, so the guide is the only list to maintain.

## Risks
- Descriptions can be wrong, so sorting by them can be too. The answer can be undone.
