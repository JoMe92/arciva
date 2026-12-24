State of the research: 24 December 2026. This is the concept as it was before the work. Steps 1 to 3 are built.

## What was built differently

| Concept | Built | Why |
| --- | --- | --- |
| Test with own photos before the work (step 0) | Limits measured with public pictures, see below | No photos of a user may be used for it |
| Groups of faces in `native/src/groups.rs` | NumPy in `services/subjects.py` | One face against thousands takes milliseconds |
| `RECOGNITION_*` settings | None, the models are in `EDIT_MODELS_DIR` | Nobody needs a second folder |
| Name and version of models in `photo_scans` | Only the name beside each vector | Enough to tell vectors apart |
| Own requests for merging | The same name makes both one | One way less to learn |
| A project backup may contain names | It never does | Nobody has asked for it |

**Things**, found by the detector in public pictures (30 things, 80 other photos), compared with SigLIP 2. The order of the results is almost perfect (mean average precision 99.5 of 100, with all found things in the list). A fixed limit separates less well:

| Limit | Pairs of the same thing above it, same kind | Different things of one kind above it |
| --- | --- | --- |
| 0.80 | 97.6 % | 6.1 % |
| **0.86, "probably the same"** | 87.8 % | 0.2 % |
| 0.90 | 69.1 % | 0 of 961 |

"Similar" starts at 0.78. The model with 8-bit numbers has a quarter of the size and needs half of the time, but reaches only 93.6, so it is not used.

**Faces**, 380 pictures of LFW, compared with SFace: no two different people are closer than 0.442. A face therefore joins a person from 0.45 on, a new group needs three clear faces above 0.50, and "similar" starts at 0.363. Grouping these pictures one after the other finds all 70 people with several pictures, places 318 of their 320 faces, and mixes up nobody. With 0.50 and 0.55 it finds 68 of them. LFW shows adults from the front in good light. Children and relatives are harder.

**Clothes** were not measured, as there is no public set of pictures for it. The limit of 0.80 is a guess, and only leads to "similar".

## In short

Three questions look alike, and each needs a different method:

| Question | Example | Method | Certainty |
| --- | --- | --- | --- |
| **What** is in the photo? | all photos with a bicycle | A detector finds things and names their kind | High for common kinds |
| **Which** thing is it? | *my* bicycle, this car | Cut the thing out, turn it into a vector, compare | Medium: suggest, let the user confirm |
| **Who** is it? | where else is this person | Compare faces, and clothes within one event | High with a visible face |

**Recommendation:** four small models that run on the server with ONNX Runtime, which Arciva already uses.

| Task | Model | Licence | Size |
| --- | --- | --- | --- |
| Find people, animals and things | D-FINE-S, trained with Objects365 (365 kinds) | Apache 2.0 | 41 MB |
| Recognise the same thing | SigLIP 2 ViT-B/16 | Apache 2.0 | 372 MB |
| Find faces | YuNet | MIT | 0.2 MB |
| Recognise faces | SFace | Apache 2.0 | 39 MB |

For each thing, Arciva stores its place in the photo, its kind and one vector of 1.5 KB. SigLIP 2 compares text with pictures as well, so the same vectors can later answer "red bicycle" without a subscription. The database stays as it is: no vector database and no extension. Build it in three steps, things first and people last, because people need a consent.

## What Arciva has already

| Exists | Answers | Is missing |
| --- | --- | --- |
| Descriptions by Claude or Codex (`photo_analysis.py`), with search by words and by meaning | What is in the photo, in detail | Which one it is. Needs a subscription, and sends a small version of the photo away. |
| Vectors of the descriptions (`photo_vectors.py`) | Photos with a similar meaning | They are made of text, so two red bicycles are the same |
| Similar photos (`similar.py`) | Shots of the same scene | The same thing in another scene |
| Object selection with SAM 2.1 (`object_tools.py`) | The exact outline of what the user clicks on | What it is, and where else |
| Loading models at a fixed version (`edit_models.py`), upright photos with ONNX (`upright.py`) | | Reused here |

The descriptions remain useful: they know "sunset" or "wedding", which a detector does not. The new analysis does not replace them, and works without them.

## State of the art

**Kinds of things.** Detectors with a fixed list of kinds are fast and mature. Models that find anything you name (Grounding DINO, SAM 3) are more flexible, but far heavier: SAM 3 is a file of 3.4 GB. They also have to know the word before they look, so each new word would mean going through the whole library again.

**The same thing.** This is called instance retrieval, and is not solved. In the benchmark [ILIAS](https://vrg.fel.cvut.cz/ilias/), models look for 1,000 particular things among 5 million other photos. A score of 100 would be perfect:

| Model | Score without extra training |
| --- | --- |
| DINOv3 ViT-L | 31.1 |
| PE-L (336 px) | 27.1 |
| DINOv3 ViT-B | 26.4 |
| SigLIP 2 ViT-L (512 px) | 25.3 |
| **SigLIP 2 ViT-B (512 px)** | **18.6** |
| DINOv2 ViT-B | 14.3 |

A personal library is much easier, because it has thousands of photos and not millions. The table still shows that no model is good enough to assign things without asking. With a small additional layer, trained for this task, the order changes: SigLIP 2 ViT-B then reaches 28.6 and DINOv3 ViT-B stays at 26.4.

**People.** Face recognition is mature. [Immich](https://docs.immich.app/features/facial-recognition) and [PhotoPrism](https://docs.photoprism.app/developer-guide/vision/face-recognition/) run it at home, with groups that grow with each import. Recognising a person by body and clothes works far worse outside of the cameras a model was trained with. In a [comparison of 11 models](https://arxiv.org/abs/2601.20598), the best score on photos of celebrities was 15 of 100 (SigLIP 2), and a specialised model such as OSNet had 3. [Apple](https://machinelearning.apple.com/research/recognizing-people-photos) therefore compares the upper body only within one event, where people wear the same clothes, and uses only the face across events. This concept does the same.

**Large language models** such as Claude describe well, but give no vector that can be compared, and would have to see each pair of photos.

## Which models, and why

**Detector: D-FINE-S with Objects365.** Its 365 kinds contain bicycle, car, van, motorcycle, dog, cat, backpack, camera and guitar. The usual list, COCO, has only 80. D-FINE-M finds more (37 instead of 31 points on Objects365) for twice the time, and suits a stronger server. RF-DETR is as good, but its files are trained with COCO. The YOLO models of Ultralytics have the AGPL licence, which does not fit to Arciva with its MIT licence.

**Same thing: SigLIP 2 ViT-B/16.** The results do not agree. In ILIAS, DINOv3 is clearly ahead without extra training. In the small test below, SigLIP 2 was the best. Three reasons decide for SigLIP 2:

- One model does two jobs: the same thing, and text such as "red bicycle", in many languages.
- Its licence is Apache 2.0, without conditions that matter here.
- It costs as much computing time as DINOv3 of the same size.

DINOv3 is the challenger. Step 0 compares both with real photos, and if DINOv3 finds clearly more, it is used instead. That has to be decided before step 2, because another model means analyzing the library again.

**Faces: YuNet and SFace.** PhotoPrism uses exactly this pair for new libraries, and has measured its limits in a library with about 88,000 faces. SFace reaches 99.4 % on the usual test (LFW), which is easier than family photos. AuraFace (Apache 2.0, 261 MB) is the alternative if SFace mixes up people. It needs about 12 times the computing time.

**Not possible: InsightFace** (`buffalo_l`, `antelopev2`), which many guides recommend. Its [licence](https://github.com/deepinsight/insightface#license) allows the models only for research that is not commercial.

**Clothes: SigLIP 2 again**, for the cut-out person. This saves a fifth model. In the comparison above it was the best on photos of celebrities, but still weak. Within one event the task is easier, but step 0 has to show that it is good enough. If not, people are found by their face only.

### Licences

All four recommended models may be used and passed on freely, also commercially. The page of SFace does not say which photos it was trained with. The licence of the file says nothing about them.

DINOv3, if it is chosen, has its [own licence](https://github.com/facebookresearch/dinov3/blob/main/LICENSE.md). It allows commercial use and passing the model on, if the licence is passed on too. It forbids military use, among other things, and Meta may change it, so it is not open source.

All models are loaded from Hugging Face when the user turns the recognition on, at a fixed version and with a checksum, as `edit_models.py` already does. The image of Arciva does not grow.

## Measurements

Measured for this concept on the Raspberry Pi 5, with public pictures only and no photos of a user.

### Whole photos or cut-out things

20 things and animals with 4 photos each from the [DreamBooth data set](https://huggingface.co/datasets/google/dreambooth), among 100 other photos from COCO. For each photo, the other three of the same thing had to come first. For "small", each photo was put into another scene, at up to a third of its width and height. The score is the mean average precision, at most 100.

| Model, 224 px | Thing fills the photo | Small, whole photo compared | Small, cut out |
| --- | --- | --- | --- |
| DINOv3 ViT-S | 95.2 | 24.7 | 95.6 |
| DINOv3 ViT-B | 95.0 | 38.8 | 95.7 |
| DINOv2 ViT-B | 95.7 | 25.7 | 95.7 |
| **SigLIP 2 ViT-B** | **99.5** | **40.7** | **99.5** |

**Cutting out matters more than the model.** One vector for the whole photo is not enough to find a bicycle in the background.

The test is small and easy, so the lead of SigLIP 2 is a hint and not a proof: the small things were cut out at their known place, not by the detector, and there are no bicycles, cars or people in it. It does not show how good the function will be in a real library. Step 0 is there for that.

### Computing time

Seconds of one processor core. The Pi was busy with other work, so these values are rather too high.

| Work | Seconds |
| --- | --- |
| D-FINE-S, per photo | 2.2 |
| D-FINE-M, per photo | 4.5 |
| RF-DETR-M, per photo | 4.6 |
| SigLIP 2 ViT-B, per thing | 1.9 |
| DINOv3 ViT-B, per thing | 1.9 |
| DINOv3 ViT-S, per thing | 0.5 |
| DINOv2 ViT-B, per thing | 2.7 |
| YuNet, per photo | 0.15 |
| SFace, per face | 0.12 |
| AuraFace, per face | 1.5 |
| Compare one thing with 100,000 others (768 numbers each, NumPy) | 0.36 |

From this follows, calculated and not measured, for four things, one face and the whole photo, on two cores:

| Photos | Time |
| --- | --- |
| One new photo | 6 seconds |
| 10,000 older photos, once | about 17 hours |
| 100,000 older photos, once | about 7 days |

This is possible in the background even on the Pi. A stronger server needs less. DINOv3 ViT-S would need less than half of it, if speed becomes more important.

## What is stored

Nothing is written into the photo or its XMP file. All of it is in five tables:

**`photo_scans`**: one row per photo. Status, attempts, error, and the version of the models, so that a later model finds the photos it has to look at again.

**`photo_things`**: one row per person, animal or thing in a photo.

| Column | Content |
| --- | --- |
| `id`, `asset_id`, `user_id` | |
| `kind` | `person`, `animal`, `thing`, or `photo` for the whole photo, which the text search needs later |
| `label`, `score` | Kind as the detector names it, and how sure it is |
| `box` | Place as fractions of the photo, in the orientation of the file. Turning the photo then changes nothing. |
| `face_box`, `face_quality` | For people with a visible face: place, size and sharpness |
| `source` | `model` or `user`, if marked by hand |
| `subject_id` | Who or which one it is, or empty |
| `assigned_by` | `model` or `user`. What the user decided is never changed. |

**`thing_vectors`**: `thing_id`, `model`, `vector`. As in `photo_vectors`, these are 16-bit floats of length 1. The name of the model is part of the key, because vectors of different models cannot be compared. Things have 768 numbers (1.5 KB), faces 128 (256 bytes).

**`subjects`**: what has a name. `id`, `user_id`, `name`, `kind`, `cover_thing_id`, `hidden`. Groups of faces without a name are here too.

**`thing_refusals`**: `thing_id`, `subject_id`. "This is not Anna."

**Space:** with four things and one face per photo, which is an assumption, 100,000 photos need about 800 MB, almost all of it for the vectors of SigLIP 2. At most ten things per photo are kept, the largest and most certain ones. Things smaller than about 48 pixels in the preview get no vector, because too little of them can be seen.

## How a photo is analyzed

```mermaid
flowchart LR
  P["preview_2048"] --> D["D-FINE: people, animals, things"]
  D -->|cut out| V["SigLIP 2: vector"]
  D -->|people| Y["YuNet: face and 5 points"]
  Y -->|aligned, 112 px| F["SFace: vector"]
  V --> DB[(Database)]
  F --> DB
  F --> G["Groups of faces (Rust)"] --> DB
```

- **Where:** another loop in the worker, `scan_forever`, beside `analyze_forever`, `store_forever` and `develop_forever`. The desktop application starts it in the same way. The import only adds a waiting row, so it stays as fast as today.
- **Input:** the stored preview with 2048 pixels, turned upright. RAW files are already developed there. Originals are not read.
- **Load:** one photo at a time, with half of the processor cores, as in `upright.py`. It pauses while photos are being imported, with `IMPORTS.pause` as `develop_forever` does.
- **Older photos:** only after the user asks for it, as with the descriptions, the newest first. The settings show the progress.
- **Errors:** three attempts, then the photo is left out until the user asks again.
- **Graphics card:** ONNX Runtime can use one with another package. The code only has to choose the provider. This is not part of the first steps.

## How the same one is found

**Things.** The vector of the chosen thing is multiplied with all vectors of the same account and of related kinds. Detectors confuse car, SUV and van, so the kinds are put into groups. If the user asks for more, all kinds are compared. The database needs no index for this, see [Measurements](#measurements). PostgreSQL could use pgvector, but the desktop application has SQLite, and two methods would have to give the same results.

The result has two parts: **Probably the same** and **Similar**. When the user confirms photos, each of them becomes an example, and a new photo is compared with the closest example. A bicycle seen from the left and from the front thus belongs together, although the two pictures have little in common. Refused photos count as examples of the opposite.

**Faces.** Each new face joins the person with the closest face, if it is close enough. If not, and at least three faces are close to each other, they become a new group. Otherwise it waits. This is the method of Immich. The first limits come from PhotoPrism: 0.72 to form a group and at most 0.95 to join one, as the distance between SFace vectors. PhotoPrism measures to the middle of a group and Immich to the closest face, so the second limit has to be measured again. Small, blurred and turned away faces never start a group.

**People without a face.** If the user asks where else a person is, Arciva also compares the clothes, but only in photos taken within about six hours. These are always shown as a suggestion, never assigned, and never used as an example for other days.

**Limits.** All limits belong to one model and are stored beside its name. The values above are starting points, which step 0 has to check with real photos.

## What the user sees

| Place | New |
| --- | --- |
| Open photo | A section **In this photo** with small pictures of the people and things found. Choosing one marks its place and offers **Where else?**, **Give a name** and **This is wrong**. |
| Open photo, nothing found | **Mark something**: click on it, SAM 2.1 finds the outline, and it can be used like all others. |
| Where else? | The library, filtered to the results, the closest first. Select and **Confirm** or **Not this one**, for many photos at once. |
| Library filters | **In the photo** (kinds) and **People and things** (names), with "and" between names |
| Search field | "Fahrrad" and "bicycle" find the kind, "Anna" the person. Both work without a subscription. |
| Smart albums | Store the new filters, for example "Anna and Ben, with bicycle" |
| Page **People and things** | Groups to name, merge, separate and hide |

"This red bicycle" needs nothing new: open one photo of it and ask where else it is. Properties without an example, such as "red bicycle" as a text, come from the descriptions. Without a subscription, SigLIP 2 can do this in step 4: the vectors are there already, and only its part for text (283 MB) is added.

### API

| Request | Purpose |
| --- | --- |
| `GET /v1/assets/{id}/things` | What was found |
| `POST /v1/assets/{id}/things` | Mark by hand |
| `GET /v1/things/{id}/matches` | Where else, with the certainty |
| `POST /v1/subjects`, `PATCH`, `DELETE` | Names |
| `POST /v1/subjects/{id}/things` | Confirm or refuse, many at once |
| `GET /v1/image-hub/assets` | New filters `things` and `subjects` |

`labels` is already the name of the filter for colour labels, so kinds are called `things`. `AlbumFilters` refuses unknown filters and must learn both.

## Where it goes in the code

| Part | File |
| --- | --- |
| Models: loading and running | `services/recognition_models.py`. The download from `edit_models.py` moves into a shared module. |
| Analysis of a photo | `services/photo_scan.py`, started in `worker/worker.py` and `worker/local.py` |
| Comparing, names | `services/subjects.py` |
| Groups of faces | `native/src/groups.rs` |
| Kinds, their groups and words | `knowledge/things.toml` |
| Filters | `routers/hub.py`, `services/photo_index.py`, `AlbumFilters` in `schemas.py` |
| Requests | `routers/things.py`, `routers/subjects.py` |

Also affected: merging duplicates keeps the names of both photos, the reset of an account deletes everything, and the assistant gets a tool for the new filters. It must not send names of people to Claude or Codex before a separate consent.

## Privacy

Photos are not biometric data by themselves. Vectors that recognise a face are: [Article 9 of the GDPR](https://gdpr-info.eu/art-9-gdpr/) protects "biometric data for the purpose of uniquely identifying a natural person". Purely personal use is [exempt](https://gdpr-info.eu/art-2-gdpr/). A photographer who works for customers is not, and will usually need the explicit consent of the people shown. This is not legal advice, and it should be checked before Arciva is recommended for professional use.

This leads to the following rules:

- People are off by default, and are turned on separately from things.
- Vectors stay in the database. They are never in exports, shared galleries, logs, or requests to an AI.
- Turning it off deletes all vectors of faces and bodies. Deleting a photo deletes its own.
- A project backup contains names only if the user chooses it, and never vectors, which can be made again.
- Arciva does not estimate age, gender, origin or mood.
- Number plates are not read. They would be the best sign for the same car, but belong to other people.

## Order

| Step | Result | Risk |
| --- | --- | --- |
| 0. Measure | Limits that fit to real photos | Low |
| 1. Kinds | Filter "bicycle", without a subscription | Low |
| 2. Same thing | "Where else is this car?", names | Medium: depends on the quality |
| 3. Same person | People with names | Medium: consent, wrong groups |
| 4. Later | Text search in pictures, videos, graphics card | |

Step 2 should only be built if step 0 shows that, for at least 8 of 10 things, half or more of the first ten results are right. Otherwise a larger model comes first. This limit is a proposal.

## Open decisions

| Question | Recommendation |
| --- | --- |
| May Arciva recognise people at all? Until now it is "not planned". | Yes, with the rules above |
| SigLIP 2 or DINOv3? | SigLIP 2, unless step 0 shows that DINOv3 is clearly better |
| Is the Raspberry Pi still the reference for this function? | It must run there, but large libraries may take days once |
| Put names into the XMP of the files, for other programs? | Later, and only on request |

## Alternatives

- **Send photos to Claude and let it compare.** Best at describing, but cannot search a library, costs part of the plan for each question, and photos leave the server.
- **Only one vector per photo.** Simple, and enough for large subjects. Small things are lost in the surroundings, see [Measurements](#measurements).
- **Use Immich beside Arciva.** Has faces and text search, but no search for the same thing, and would store all photos twice.
- **pgvector or a vector database.** Useful from millions of vectors on, and not available for SQLite.

## Sources

- Things: [ILIAS](https://vrg.fel.cvut.cz/ilias/), [DINOv3](https://arxiv.org/abs/2508.10104), [D-FINE](https://github.com/Peterande/D-FINE), [RF-DETR](https://github.com/roboflow/rf-detr), [SAM 3](https://huggingface.co/facebook/sam3), [SigLIP 2](https://huggingface.co/google/siglip2-base-patch16-224)
- People: [YuNet](https://huggingface.co/opencv/face_detection_yunet), [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface), [AuraFace](https://huggingface.co/fal/AuraFace-v1), [thresholds of PhotoPrism](https://github.com/photoprism/photoprism/blob/develop/internal/ai/face/README.md), [Apple](https://machinelearning.apple.com/research/recognizing-people-photos), [comparison of models for bodies](https://arxiv.org/abs/2601.20598)
- Files for ONNX: [D-FINE-S](https://huggingface.co/onnx-community/dfine_s_obj365-ONNX), [SigLIP 2](https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX), [DINOv3 ViT-B](https://huggingface.co/onnx-community/dinov3-vitb16-pretrain-lvd1689m-ONNX)
