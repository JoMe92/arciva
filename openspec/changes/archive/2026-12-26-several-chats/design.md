## Decisions

### What "projects" means

A chat optionally belongs to one photo project of Arciva (`agent_chats.project_id`, set to null when the project is deleted). The other reading, folders that users name freely as in other chat applications, would be a second way to sort next to the projects users have already, for a list that is short for most accounts.

The membership only sorts the list. A request is about the page that is open, as before, so a chat of the project "Lisbon" can be asked about another project.

Folders can be added later without a change of the chats: a table of folders, one more nullable column in `agent_chats`, and one more kind of `ChatGroup` in `AgentChats.tsx`, which builds the list from groups with a title already.

### Who chooses the id of a chat

The page does, as it does for a request. A chat begins with its first request: `POST /v1/agent/turns` with a `chat_id` nobody has creates the chat. So "New chat" needs no request to the server, an empty chat is never stored, and a request that is sent twice does not begin two chats. An id that belongs to another account is refused like a full one: "Please start a new chat."

### Title

The first 60 letters of the first request, cut at a word, with "…". No request goes to the AI for it: a title is not worth a part of the plan, and it must be there before the answer.

### What is kept

Before, a conversation kept its newest 30 requests and deleted the rest, because what is needed to undo an answer can be the values of thousands of photos. With several chats, a limit per chat would have no end.

- Requests and answers stay until the user deletes their chat. They are text.
- What is needed to undo and to continue (`agent_orders`, `agent_turns.undo` and `memory`) is kept for the newest 30 answers of the account, counted over all chats. An older answer says "This answer is too old to be undone."
- A chat shows its newest 100 requests, and says how many it leaves out.
- A chat takes 200 example pictures, as the conversation did.

### One request per account

The assistant is a program on the server with a limit of the plan, and the Raspberry Pi runs one of it well. `_running` stays a dictionary by account. A second request says in which situation it is: "…still working on your last request" in the same chat, "…still working in another chat" otherwise. `GET /v1/agent/chats` names the chat and the request in work, so the page can follow an answer in a chat it does not show.

### Requests from before

`_give_requests_a_chat` in `schema_utils.py` runs with every start and gives each account one chat for the requests that have none. Example pictures from before are in the folder of the account, not of a chat. `agent_pictures.find` still finds them there, and they are deleted with the chat that names them.

### App that is newer than its server

`getChats` turns a 404 into `single: true`. The page then shows the conversation of `GET /v1/agent/turns` without a list, sends no `chat_id`, and "New chat" asks before it calls `DELETE /v1/agent/turns`, which such a server still has.

## Not done

- Search in chats, and a title written by the AI.
- More than one request at a time.
- Sharing a chat with another account.
