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

**Update, 26 December 2026**: The first measurements used pictures that were cut to one face, where the whole way from the photo to the person cannot fail. With whole photos and harder faces, all from public sets:

| Measured | Before | Now |
| --- | --- | --- |
| Faces found (50 photos of WIDER FACE, 152 faces from 28 pixels on) | 84 % | 91 % |
| Faces stored for two people at once, in the same photos | 10 | 0 |
| Faces placed (38 people of AgeDB at many ages, among 242 others) | 89.5 % | 95.5 % |
| Faces in a wrong group (of 1,186, mean of three orders) | 0 | 0.3 |

A face stored twice made a second group of the same person, as nobody can be in a photo twice. Photos are now searched for faces in parts too, each face belongs to one person, and faces that wait are compared again when somebody close to them joins.

What stays is the limit of SFace. Of two photos of one person, this share is above 0.45: 97 % in LFW, 74 % with years between them (CALFW), 50 % with the head turned (CPLFW). A lower limit mixes people up: with 0.363, 64 of the 1,186 faces were in a wrong group. AuraFace was not better in LFW (96 % against 99 % at one mistake in 10,000 pairs); on harder faces it was not measured. A vector from the face and its mirror image gained less than 1 % at the same rate of mistakes.
