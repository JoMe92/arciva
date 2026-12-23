## Why
The assistant could move sliders, but not reach a look somebody has in mind, and its answers about photography rested on nothing that could be checked.

## What Changes
- Example pictures can be attached, pasted or dropped. Their look is measured and transferred.
- A library of 22 photographers, with what editing cannot do.
- A collection of checked facts about photography, and a calculator.
- The start page has a line that leads to the assistant.

## Capabilities
### Modified Capabilities
- `chat-assistant`: looks of examples, photographers, knowledge.

## Impact
`backend/app/knowledge`, `backend/app/services/{look_match,knowledge,agent_pictures,agent,agent_tools}.py`, `/v1/agent/pictures`, `frontend/src/features/agent`.
