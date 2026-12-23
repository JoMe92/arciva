## Why

Describing, turning and rating photos is work before the work, and photos can only be found by words somebody typed. Claude Code or Codex can look at each imported photo, with the subscription the user already has. Beside that, a device was logged out after 14 days even if it was used daily, and the log in button stayed grey when a password manager filled the fields silently.

## What Changes

- **Settings → AI** unlocks the functions: sign in to Claude Code or Codex on the server, then switch on. Arciva never sees the credentials.
- Imported photos are described in English. The model on the server turns them first (see auto-rotate), and the AI turns what is left. Of 60 photos lying on their side, the model finds 54 and the AI 3 of 12 tries with the other 6. Neither turned an upright photo. The description is written to the file, shown above the data of the photo and found by the search.
- Ratings and picks are suggestions, apart from those of the user, and are taken over for one or many photos in one step. Picks are the best of the whole library.
- **Search by meaning** in library and projects. With a key for a text service (TensorX), embeddings find the candidates and a small model chooses. Without one, the program of the user does both.
- Development only: an MCP server and a command let Claude Code or Codex operate Arciva.
- An existing sidecar of a RAW file is edited. Before, writing a rating replaced it with everything other programs had stored there.
- A device stays logged in while it is used. The log in page asks the server once less before it appears.

## Impact

- Affected specs: ai-photos (new), accounts, photo-details
- Affected code: `assistants.py`, `text_service.py`, `photo_*.py`, `annotations.py`, `security.py`, `routers/ai.py`, worker, `backend/tools`, `features/ai`, `AuthGate.tsx`
- New tables `photo_analyses` and `photo_vectors`, created at the start
