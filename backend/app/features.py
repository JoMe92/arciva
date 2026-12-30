"""What this server can do, for apps that are newer than it.

A name is added with the first version that can do it, and never removed. An app that
does not find it, or gets no answer at all from an older server, hides what needs it.
"""

FEATURES: tuple[str, ...] = (
    # `source` of photos: with an upload, by hand, for photos from before, as a filter.
    "photo-source",
    # Kinds of these photos: as a filter, found by request, and by hand.
    "photo-kinds",
    "phone-ai",
    "codex-sign-in",
    # Uploads take the ID that a phone gave the photo, its marks, and whether edits
    # follow.
    "phone-ids",
    # An upload can also say "not-phone" and "unknown" as its `source`.
    "upload-sources",
    # `sort` of `/v1/image-hub/assets` and `/assets/compact`.
    "library-order",
    # Edits keep everything of `tests/fixtures/edit_fields.json`: a look as a step, the
    # corners of a perspective, grain like film, the template of a layer, and what waits
    # while a photo is in black and white. Looks keep their group, and one below them.
    "look-steps",
    # A new gallery can say with `delivers_id` whose selection it delivers.
    "gallery-deliveries",
    # `existing` of `/v1/gallery-host/fly` only connects to one that is there.
    "gallery-host-again",
    "client-feedback",
)
