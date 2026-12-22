## Hidden rows

About forty queries read photos or their project links. Adding a condition to each is easy to forget, so the session adds it to every select (`with_loader_criteria`). Queries that need hidden rows say so with the option `include_deleted`: the trash itself, images of trashed photos, the search for duplicates, and processing.

## One mark per link

Moving a photo to the trash marks its links with the same time as the photo. Counts and covers of projects therefore only look at links. Restoring brings back exactly the links with that time, not those the user had removed before.

## Same photo again

Importing a photo that is in the trash takes it out of the trash instead of storing it twice. It returns to the project it is imported into, not to all earlier ones.

## Files

Files are deleted after the database has forgotten the photo. If the server stops in between, a file is left over, never a photo without a file.
