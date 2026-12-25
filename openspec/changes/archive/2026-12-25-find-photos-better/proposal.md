## Why

The search by meaning reads descriptions. It needs the AI functions, finds no photo that was not analyzed, and only as much as the description says. "Anna on the beach, summer 2024" goes to a language model as a whole, although a date and a name are true or not, and nobody has to guess them.

At the same time, the recognition of things already stores for every photo what it looks like, in a form that the same model can compare with words. Nothing ever asked for it.

## What Changes

- **Search by the look**: the question is also compared with the photos themselves, on the server. This works without the AI functions, costs nothing, and finds photos without a description.
- **All ways together**: with descriptions, the look becomes a third ranking beside embeddings and words, before a model chooses. If that model cannot answer, the look does.
- **Conditions**: dates, stars and names of recognised people in a question limit the photos first. Each is shown and can be taken back. None is sent to an AI as part of the question.
- **Photos that look like this**: an open photo leads to others with a similar scene.

## Impact

- Capabilities: ai-photos, photo-recognition
- New package: `sentencepiece`, which splits words the way the model learned them
- Two more model files in `EDIT_MODELS_DIR`, about 290 MB. No new setting, table or column
- `POST /v1/ai/search` gets `without`, and answers with `conditions`, `missed`, `more` and `problem`. `GET /v1/ai` gets `can_search`. New: `GET /v1/assets/{id}/alike`

## Limits

- The look knows no "without", no text in a photo and no names.
- It needs the recognition of things, which takes hours for a large library on a Raspberry Pi. A switch only for the search would be one more decision for the user, and is left for later.
- Conditions are read in English and German. Other languages still work, but as part of the question.

The research and the measurements are in [design.md](design.md).
