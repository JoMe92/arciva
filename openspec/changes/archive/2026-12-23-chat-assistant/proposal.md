## Why
Everything in Arciva takes knowing where it is. Somebody who wants a project of all photos, or a brighter picture, should be able to say so. Claude Code and Codex can already operate Arciva for developers.

## What Changes
- A chat beside every page operates Arciva: find, look, develop, rate, turn, arrange, export.
- Photos are developed with the adjustments of Chroma Lab, never generated.
- Steps are visible while they happen. All changes of an answer are undone together.
- The trash, removing photos from projects and changes to more than 50 photos wait for the user.
- The tools for developers are replaced by those of the chat.

## Capabilities
### New Capabilities
- `chat-assistant`: the chat, its tools and its boundaries.
### Modified Capabilities
- `ai-photos`: no separate operation by an agent.

## Impact
`backend/app/services/{agent,agent_tools,assistants}.py`, `/v1/agent`, table `agent_turns`, `frontend/src/features/agent`, `mcp` as a dependency of the server.
