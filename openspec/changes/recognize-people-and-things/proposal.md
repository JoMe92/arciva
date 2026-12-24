## Why

Arciva can find photos that show *a* bicycle, if the AI has described them. It cannot find *this* bicycle, this car or this person again. Those are different questions: a description says what something is, not which one it is. For the second question, Arciva has to compare the thing itself with the things in all other photos.

## What Changes

- A new analysis on the server finds people, animals and things in each photo, and stores where they are and what they look like. No photo leaves the server, and no subscription is needed.
- The library can be filtered by what is in a photo, for example bicycle, dog or car.
- An open photo shows what was found in it. Choosing one of them answers "Where else?": the photos with the same person or the same thing, the closest first.
- People, pets and things can get a name. A name is a filter, can be combined with all others, and works in smart albums.
- Arciva groups faces by itself. For things, it only suggests, and the user confirms.
- Something the analysis missed can be marked by hand, with the tool that already selects objects for editing.
- Recognising people is off until the user turns it on, separately from things, because it creates biometric data.

## Impact

- New capability: photo-recognition
- New tables: photo_things, thing_vectors, subjects, thing_refusals, photo_scans
- New settings: RECOGNITION_MODELS_DIR, RECOGNITION_THREADS
- Affected code: worker, search and filters of the library, smart albums, photo details, settings, assistant, deleting of photos and accounts
- Changes a decision: docs/feature-comparison.md lists "Recognising people" as not planned, because of the Raspberry Pi and the biometric data. The measurements and the consent in [design.md](design.md) answer both points. If this proposal is accepted, that line changes and a decision record is added.

## Limits

- Two bicycles of the same model and colour cannot be told apart, unless something visible differs. The same is true for cars without a readable number plate.
- A person seen only from behind can be found within one event, by the clothes. Across days, the face is needed.
- Videos are not analyzed at first.

The research, the models, the measurements and the open decisions are in [design.md](design.md).
