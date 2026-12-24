Each step can be released on its own.

## 0. Decide and measure
- [x] 0.1 Answer the open decisions in design.md
- [x] 0.2 Decision record for biometric data
- [ ] 0.3 Test set of own photos, outside of the repository: about 20 things and 20 people, 10 photos each. Public pictures were used instead.
- [x] 0.4 Compare SigLIP 2 with DINOv3, measure the limits, and correct the values in design.md, with public pictures

## 1. What is in a photo
- [x] 1.1 Tables, for PostgreSQL and SQLite, and deleting with photo and account
- [x] 1.2 Loading models at a fixed version, shared with `edit_models.py`
- [x] 1.3 Loop in the worker and in the desktop application, with pause, attempts and older photos
- [x] 1.4 Detector, with groups of its classes and words in German and English
- [x] 1.5 Filter `things` in library and smart albums, and in the search for words
- [x] 1.6 Settings: turn on, progress, delete everything

## 2. The same thing
- [x] 2.1 Vectors of the cut-out things, and comparing them
- [x] 2.2 Things in the open photo, and "Where else?"
- [x] 2.3 Names, confirming and refusing, filter `subjects`
- [x] 2.4 Marking a thing by hand with the existing object selection

## 3. The same person
- [x] 3.1 Consent, separate from things
- [x] 3.2 Finding, aligning and comparing faces
- [x] 3.3 Groups, which grow with each import
- [x] 3.4 Page "People": name, merge, separate, hide
- [x] 3.5 People without a visible face, within one event

## 4. Later, if needed
- [ ] 4.1 Search with free text without a subscription, with the text part of SigLIP 2
- [ ] 4.2 Names for the assistant, after a separate consent
- [ ] 4.3 Videos, graphics card

## 5. Checks for each step
- [x] 5.1 Tests with a second account for every query
- [x] 5.2 Phone and desktop
- [ ] 5.3 Import on the Raspberry Pi stays as fast as before
