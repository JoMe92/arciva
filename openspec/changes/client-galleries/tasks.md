Each part can be released on its own. Part 1 needs no gallery host.

The page of the visitor came first, to look at it: `backend/share` with `python -m backend.share.demo`, and `frontend/src/visitor`. It covers the side of the visitor in 2.1, 2.2, 3.1 to 3.4, 4.2 and 5.1. Part 2 came before part 1: Arciva publishes galleries to the host, sets it up at Fly.io, and has a page for each gallery with its photos and all feedback. Photos can be added, removed and updated. Galleries are still public from the start, without a draft, and are listed in the library, not in the project. Local and hosted galleries use the same visitor page. Local feedback lives in `gallery_visitors`, `gallery_marks` and `gallery_comments`. The gallery keeps hosted feedback and numbered copies as JSON, including the framing of each new copy on the owner’s server.

Changed on the way: a key instead of signatures and six words, and whole feedback instead of events, see [design.md](design.md#connection).

## 0. Before
- [ ] 0.1 Decide the open questions in [design.md](design.md#open-questions)
- [ ] 0.2 Merge #463, which changes galleries
- [x] 0.3 Decision record: galleries on a host of their own

## 1. Galleries in the project
- [ ] 1.1 Table `gallery_photos` with stable numbers. Move `galleries.photos` over, on PostgreSQL and SQLite, and keep files and links
- [ ] 1.2 Drafts: create, rename, duplicate, delete. Add, remove and order photos. Both files of a RAW and JPEG pair stay together
- [ ] 1.3 "Add to gallery" in the bar for selected photos, in the menus and for the open photo, with undo
- [ ] 1.4 Row of galleries in the project, and an open gallery in the grid
- [ ] 1.5 Publish and update: render only what changed, change to the new state in one step, name the open changes
- [ ] 1.6 Continue after a restart instead of "failed". Delete copies at the end
- [ ] 1.7 Project backup contains drafts. Older versions can still read it
- [ ] 1.8 Tests: second account, trash, photo removed from the project, old links, 500 photos
- [ ] 1.9 User guide and specifications

## 2. The gallery host
- [x] 2.1 Package `backend/share/`: routes for visitors, rules, store. The server uses it for its own address
- [ ] 2.2 Second entry of the frontend for visitors. Measure what a visitor loads before and after
- [ ] 2.3 Mode `gallery-host` and a small image. Compose file with Caddy, without access log
- [x] 2.4 Connect with a key, set up at Fly.io, disconnect. Settings page
- [x] 2.5 Description, missing files, continue, change in one step
- [x] 2.6 Fetch and check feedback
- [x] 2.7 End, 90 days without contact, orders that wait while the host is away
- [ ] 2.8 Password hash for the host. Measure Argon2 on 1 GB of memory
- [x] 2.9 The dialog offers "This server" or the gallery host, and says who can open the link
- [ ] 2.10 Desktop application: publish through the host, continue after sleep
- [ ] 2.11 Tests with a host that lies: unknown photos, huge texts, old states, repeated events
- [ ] 2.12 Trial on Fly.io: memory with 256 MB and 1 GB, costs, limit for traffic
- [ ] 2.14 Samples through the public link, and one button to take everything offline
- [ ] 2.13 Instructions: rented server, updates, removing it again

## 3. Feedback
- [x] 3.1 Visitors with a name, own selection, move the selection of today
- [x] 3.2 Comments with answers, on photos and the gallery. "Done" and delete
- [ ] 3.2a Block a visitor
- [x] 3.3 Marks: point and area first, then arrow and free line. Checked on phone and desktop
- [x] 3.4 Stars, if the owner wants them
- [x] 3.5 In the project: sign on the photo, filters, thread, marks over the photo while editing
- [x] 3.6 Marks after a new crop or turn
- [ ] 3.7 List of file names
- [ ] 3.8 Limits, and tests against scripts in names and comments
- [ ] 3.9 The assistant cannot be ordered by a comment

## 4. Downloads
- [x] 4.1 Full size without metadata
- [ ] 4.2 ZIP as a stream, that can be continued if possible
- [ ] 4.3 Watermark
- [ ] 4.4 Say before publishing how much space and time full size needs

## 5. The page and embedding
- [ ] 5.1 Text, cover, sender, logo, links to imprint and privacy notice. Take over `feat/gallery-sender`
- [ ] 5.2 Neutral page for messengers, visits counted only by the data
- [ ] 5.3 Embedding with a link of its own and allowed websites. Tests that everything else stays closed for frames
- [ ] 5.4 Hints on privacy, read by somebody who knows the law

## 6. Notices and rounds
- [ ] 6.1 Marks at project and gallery
- [ ] 6.2 Notice in the app for Android
- [ ] 6.3 Email to the owner, with settings for a mail server
- [ ] 6.4 Versions at comments, "What is new" for visitors
