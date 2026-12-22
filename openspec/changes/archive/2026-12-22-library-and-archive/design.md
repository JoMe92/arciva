## Context

The library API joins photos through their project links, which hides photos without a project. Older columns are added lazily by request handlers with a statement SQLite does not support.

## Decisions

**All photos is the default source.** The source switch reads All · Projects · Dates. The import dialog inside a project uses the same browser and gets the same default.

**Outer join from the photo.** Queries start at `assets` and filter by the owner of the photo. Links and ratings are joined optionally.

**Every date level shows photos.** Choosing 2026 lists all photos of 2026. Month and day narrow the list.

**Sorted by capture date.** This is the only order that is stable across projects. Photos of one project keep the order of being added.

**A light viewer, not the editor.** Edits belong to a photo inside a project. The library shows the preview, supports next and previous, and links into the projects. It is an overlay with its own history entry, so the back gesture closes it.

**Columns are added at startup.** One function compares the table with the wanted columns and adds the missing ones. SQLite and PostgreSQL both support the plain `ADD COLUMN`.

**Archive carry-over.** The browser sends its stored list once and removes it after the server accepted every project.

**The same navigation on every main page.** Projects, Library and Archive stay in the same place. Actions of a page such as New, Filters and Import move to the header. On phones, settings and logging out share one menu, so nobody logs out by accident.

**Undo instead of asking.** Archiving a project happens at once and shows a message with Undo.

**No fallback for old servers.** The web app and the server are released together. The fallback also turned a 404 for a deleted project into wrong data for the rest of the visit.

## Risks

- Offset paging can skip a photo when others are imported at the same time. Reloading fixes it, as before.
