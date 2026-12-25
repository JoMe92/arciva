# ADR-0009 — People and Things Are Recognised on the Server

**Status**: Accepted, December 2026.

**Context**: Users want to find the same person, animal or thing in other photos. Until then, recognising people was "not planned", because of the Raspberry Pi and because vectors of faces are biometric data ([Article 9 of the GDPR](https://gdpr-info.eu/art-9-gdpr/)).

**Decision**:

- Four small models with free licences run in the worker with ONNX Runtime: D-FINE-S finds people and things, SigLIP 2 compares things, YuNet and SFace find and compare faces. Nothing is sent anywhere.
- Each account turns it on for itself. People are separate from things and off by default, next to a note about biometric data. Turning it off deletes the vectors, groups and names.
- Vectors and names are only in the database. They are not in exports, shared galleries, project backups, logs or requests to an AI.
- Faces are grouped by the server. For things, the server only suggests, as no model is certain enough. What the user confirmed or refused is never changed by a model.
- Arciva does not estimate age, gender, origin or mood, and does not read number plates.
- Vectors are compared with NumPy in the process that needs them. There is no vector database.

**Alternatives**: InsightFace, whose models may only be used for research. Claude or Codex, which cannot compare a whole library, and to which photos would have to be sent. pgvector, which SQLite does not have.

**Consequences**: About 450 MB of models (since December 2026 about 740 MB, as words can be compared with photos) and 600 MB of memory while photos are looked at. Another model means looking at all photos again; vectors therefore carry the name of their model. Photographers who work for customers need the consent of the people shown, which Arciva says but cannot check. The research and the measurements are in the [change](../../../openspec/changes/archive/2026-12-24-recognize-people-and-things/design.md).
