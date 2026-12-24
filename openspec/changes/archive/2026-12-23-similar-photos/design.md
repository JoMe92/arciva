## Decisions
- A photo is described by 512 bits (whether it becomes brighter from one spot to the next, in a grid of 16 × 16) and the average colors of 4 × 4 parts. On the 23 test photos, the shots of one scene differ in at most 29 % of the bits and 6 of 255 in color; the photos with the next closest structure differ by 22 in color. The limits are 30 % and 9, or 35 % and 14 within a minute.
- All pairs are compared, in Rust on all cores. 5000 photos take 1.7 s the first time and 0.75 s afterwards on a Raspberry Pi 5, including the answer.
- The descriptions are kept in memory, by content of the file. They are quick to make from the smallest preview, so a column in the database is not worth a migration.
- The RAW and the JPEG file of a shot count as one photo and leave together.
- The suggestion is the photo with the best rating, then a picked one, then the one with more pixels, then the larger file, which is usually the sharper one. Nothing is marked without a click.

## Risks
- Shots with a clearly different frame are not found. Better too few than unrelated photos in a group.
