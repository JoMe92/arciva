## Why

An account had one conversation with the assistant. "New chat" deleted it, although its name promised a second one, and with it went the way to take back what the assistant had changed. Whoever worked on two things had to choose which one to lose.

## What Changes

- **Several chats.** "New chat" begins an empty chat and deletes nothing. The chat lists all chats with their title and the time of the last request, and each can be opened, renamed, moved to the archive, brought back and deleted.
- **Sorted by project.** A chat can belong to a project of Arciva. One that begins in an open project belongs to it, and users can move it. The list shows the chats of the open project first.
- **Memory per chat.** What the assistant remembers, a text that was begun, attached pictures and requests that were not sent belong to one chat.
- **One request at a time**, as before, but for the account: another chat says where the assistant works and leads there.
- **Deleting is its own step**, with a question that says what stays.
- **BREAKING** `DELETE /v1/agent/turns` is gone. `DELETE /v1/agent/chats/{id}` deletes one chat.

## Impact

- Capabilities: chat-assistant
- Database: new table `agent_chats`, new column `agent_turns.chat_id`. The requests an account has become one chat.
- API: `GET /v1/agent/chats`, `GET /v1/agent/chats/{id}/turns`, `PATCH` and `DELETE /v1/agent/chats/{id}`. `POST /v1/agent/turns` and `POST /v1/agent/pictures` name their chat. `GET /v1/agent/turns` stays and answers with the chat that was used last.
- Files: example pictures are in a folder for each chat.

## Limits

- "Projects" are the photo projects of Arciva. Folders that users name freely are not part of this change. See `design.md` for how they would fit in.
- Only the newest 30 answers of an account can be undone and continued, whichever chats they are in. Before, the conversation kept 30 requests and deleted the rest.
- An account still has one request in work at a time.
- An app that is newer than its server shows the one conversation of this server, and says before "New chat" deletes it.
