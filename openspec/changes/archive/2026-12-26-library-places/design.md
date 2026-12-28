## Similar photos

**Before.** `GET /v1/image-hub/similar` read the small pictures of all photos, described them and compared all with all, in the request. The result was kept per account in the memory of the API process, for as long as the newest photo stayed the same. The page waited without a number. On a Raspberry Pi 5, 20,000 photos need about 35 seconds to describe and up to 13 seconds to compare, while other work waits.

**Now.**

| Step | Where | What is stored |
| --- | --- | --- |
| Describe a photo | Worker, 500 photos at a time, from the small picture of 256 px | `photo_looks.look` |
| Compare new photos with all | Worker, 5,000 new photos at a time, in the native module | `photo_looks.group_id`, `compared` |
| Show the groups | Request, reads only | nothing |

- **One row for each photo** in `photo_looks`. `look` is empty (`NULL`) while the small picture does not exist yet, and `b""` if it cannot be described. Such photos count as compared, so that the number reaches the end.
- **Only new against known.** The native function `similar_pairs(photos, first_new)` returns the pairs in which the later photo is new. The pairs join groups: a new photo takes the group of its partner, and two groups that meet become one, the smaller one moves.
- **The request does not compare.** It reads the photos that have a group, joins RAW and JPEG as before, leaves out the trash, and suggests one photo. Exports get no group.
- **Measured** on a Raspberry Pi 5 with 20,000 made-up photos in SQLite, a third of them in groups of four: 0.45 to 0.62 s of processor time for the groups and the progress. Other programs used all cores during the measurement, so the answer itself took 5 to 8 s then. The second in the specification is for a computer that is not overloaded.
- **Trash.** A photo in the trash keeps its row and its group. The page leaves it out, and shows it again when it is restored, without a new comparison.
- **When.** Every 5 seconds the worker asks whether photos were imported since, which costs nothing. Only then, and every 10 minutes for what nothing announced, it searches the library for photos without a description. It waits while imports work, like the other background tasks.
- **Progress.** `photos` is the number of photos that can be compared, `compared` those that are done. The page asks again every 2 seconds while they differ.

**Not chosen.**
- *A job that the page starts:* the user would wait at the first visit, and each new photo would need a new start.
- *Compare during the import:* imports would be slower, and a photo is only comparable once its small picture exists.
- *Stacking similar photos in the grid of a project:* a project already has stacks, which the user makes. Joining both needs rules of its own: what happens with a stack of the user, and with stars of the photos below. It stays a later change.

## Where things are

| Thing | Before | Now | Why |
| --- | --- | --- | --- |
| Drafts of a project | Library › Collages | In the project, left beside the photos; on a phone under "Project" | They are made of its photos, and needed while working there |
| All drafts | Library › Collages | Projects › Collages, books and films | Each belongs to a project; drafts from the library are the exception |
| Color profiles | Library › Color profiles | Fourth place of the navigation | They describe cameras and films, and are used in every project |

- **Four places.** The design system allows three to five. On a phone, four fit the bar at the bottom at 360 px.
- **The name stays "Color profiles".** A name with "cameras" would not cover film profiles and lookup tables, which are on the same page.
- **No shortcut** for the new place: Shift+C compares photos.
- **Addresses stay:** `/creations` and `/color-profiles`. Links in notices and from the editor keep working.
- **Projects get a second row** with "All projects" and "Collages, books and films", as the library has. The archive stays a place of its own.
- **"New…" in a project** takes the selection if two or more photos are selected, and starts with an empty page otherwise. One selected photo is usually just the open one.

## Calibrate from the page

The window of the color chart needs a RAW photo. The page asks for one with the photo picker of the library, limited to RAW photos, and opens the same window without the parts that apply something: "Take from the chart" and "Apply to". The button is "Save". Applying stays in the project, where the photos are.

## Older servers

The interface of the app for phones can be newer than the server. It reads `photos`, `compared` and `project_title` with a default, and filters the drafts of a project itself if the server sends all.
