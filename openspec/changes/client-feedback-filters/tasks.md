## 1. Review in the project and the gallery

- [ ] 1.1 Build the [six-photo fixture](konzept.md#sechs-fotos-als-probe) twice, for local and hosted feedback. Start with failing assertions for the exact ID sets. Include two identical names, an earlier link, two galleries sharing a file, repeated comment IDs and a second account.
- [ ] 1.2 Implement the scoped matcher, compact summaries and owner detail keys. Test star-only, comment-only, cleared stars, selection without sending, owner replies, whole-gallery messages, removed copies and trash. Keep old responses and visitor permissions compatible.
- [ ] 1.3 Add rating changes to gallery news, label the unit and expose the project entry. Replace implicit acknowledgement on selection reads. Test an overview that fails to load, a racing new comment, duplicate snapshots, cleared ratings and retry without resolving a comment. If adding a revision column, register it in models.py and ADDED_COLUMNS in schema_utils.py for both databases. Link back from a gallery, including a photo without a project.
- [ ] 1.4 Extend the project and gallery filters, active chips, reset and counts. Keep suggested stars in the default minimum. Check an accepted suggestion, RAW/JPEG matches on either file, mixed evidence across files, collapsed stacks and an open photo during refresh.
- [ ] 1.5 Show each rating and matching comment in the inspector. Test selecting a mark after crop and turn, old-link warnings, answer visibility, failed save with draft retained, closing and reopening the last request, and the next match. Verify identical originals, personal marks and exports.
- [ ] 1.6 Run the focused gallery selection, hosted sharing, navigation, gallery page and workspace feedback tests. On the Raspberry Pi 5 measure first grid paint, response size, query count and filter latency with 5,000 project photos and overlapping 500-photo galleries. Preserve the [project list budget](../../specs/project-photo-list/spec.md#requirement-large-projects-open-quickly). Compare cold and warm runs with the existing application.

## 2. Library and saved filters

- [ ] 2.1 Compare the indexed approach with the first-step matcher for results, query plans, memory and update costs. If adopted, implement schema, batched rebuild and transactional updates on SQLite and PostgreSQL. Cover host replacement, deletion, restore, an interrupted rebuild and account isolation.
- [ ] 2.2 Filter before paging, count unique visible photos and require a named project for personal comparisons. Test a match on the last page, a photo in two projects with different ratings and a photo with no project.
- [ ] 2.3 Carry filters through the hub, display, smart albums and session restore. Test an outdated server, deleted gallery, missing visitor, two accounts, sign-out, offline retry and a phone without a server.

## 3. Before each release

- [ ] 3.1 Check English and German wording, both themes, keyboard and screen reader, and 200% text at 360, 390, 844×390, 1024 and 1440 px. Follow [LAY-14, KEY-12, FORM-10, PHOTO-6 and FB-18](../../../docs/design-system/rules.md).
- [ ] 3.2 Give a photographer the opening question in the [concept](konzept.md). Observe whether they reach photo 01, explain why 02 and 04 are absent, close the right request and find it again without opening a visitor link.
- [ ] 3.3 Update the user guide and applicable specifications with the delivered scope. Run the repository check plan and affected suites, including the full checks for shared schema or account changes.
