## Decisions

**Exiftool instead of Pillow.** Pillow reads EXIF from JPEG, but not from most RAW formats, and not IPTC. Exiftool writes all three output formats.

**One process for the whole job.** Starting exiftool takes longer than copying the tags of a photo. All photos go through one argument file.

**A list of allowed tags.** Orientation, dimensions, thumbnails and maker notes describe the original pixels and would be wrong in the rendered file. Listing what is copied keeps them out, and places too, which exist in EXIF, XMP and IPTC.

**Metadata is optional, privacy is not.** If the tags cannot be copied, the export is delivered without them and the log says so. If the place cannot be removed from a copied file, the job fails instead of publishing it silently.
