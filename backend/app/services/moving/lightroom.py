"""Catalogs of Lightroom Classic, which are SQLite databases.

Adobe does not document them. Tables and columns that a version lacks are left out.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterator
from typing import Any

from . import adobe
from .catalog import CatalogFile, CatalogNotes, CatalogPhoto, tree_paths
from .lua import LuaError, read_table
from .record import PhotoRecord, Version, clean_keywords, clean_text, number

_COLLECTION = "com.adobe.ag.library.collection"
_SMART = "com.adobe.ag.library.smart_collection"
# A quarter clockwise is "BC": the corner that was top right is at the top left.
ORIENTATIONS = {
    "AB": 1,
    "BA": 2,
    "CD": 3,
    "DC": 4,
    "AD": 5,
    "BC": 6,
    "CB": 7,
    "DA": 8,
}
_JPEG = {"jpg", "jpeg"}


def is_catalog(file: CatalogFile) -> bool:
    return file.has("Adobe_images", "id_local", "rootFile") and file.has(
        "AgLibraryFile", "id_local", "folder"
    )


class LightroomCatalog:
    app = "lightroom"

    def __init__(self, file: CatalogFile) -> None:
        self._file = file
        self.notes = CatalogNotes()
        roots = {
            row["id_local"]: row["absolutePath"] or ""
            for row in file.rows("AgLibraryRootFolder", "id_local absolutePath")
        }
        self._folders = {
            row["id_local"]: (
                roots.get(row["rootFolder"], ""),
                row["pathFromRoot"] or "",
            )
            for row in file.rows("AgLibraryFolder", "id_local rootFolder pathFromRoot")
        }
        self._keywords = {
            row["id_local"]: (row["name"], row["parent"])
            for row in file.rows("AgLibraryKeyword", "id_local name parent")
        }
        self._develop = file.places("Adobe_imageDevelopSettings", "image")
        self._albums: dict[Any, str] = {}
        collections = {}
        for row in file.rows(
            "AgLibraryCollection", "id_local name parent creationId systemOnly"
        ):
            collections[row["id_local"]] = (row["name"], row["parent"])
            if number(row["systemOnly"]):
                continue
            if row["creationId"] == _COLLECTION:
                self._albums[row["id_local"]] = ""
            elif row["creationId"] == _SMART:
                self.notes.left["smart_albums"] += 1
        for id_ in self._albums:
            self._albums[id_] = "/".join(tree_paths(collections, id_))

    def close(self) -> None:
        self._file.close()

    def _links(self, table: str, column: str) -> dict[Any, list[Any]]:
        links: dict[Any, list[Any]] = defaultdict(list)
        for row in self._file.rows(table, f"image {column}"):
            links[row["image"]].append(row[column])
        return links

    def photos(self) -> Iterator[CatalogPhoto]:
        file = self._file
        files = {
            row["id_local"]: row
            for row in file.rows(
                "AgLibraryFile", "id_local folder baseName extension sidecarExtensions"
            )
        }
        keywords = self._links("AgLibraryKeywordImage", "tag")
        albums = self._links("AgLibraryCollectionImage", "collection")
        captions = {
            row["image"]: row["caption"]
            for row in file.rows("AgLibraryIPTC", "image caption")
            if row["caption"]
        }
        copies: dict[Any, list[Any]] = defaultdict(list)
        columns = (
            "id_local rootFile masterImage pick rating colorLabels orientation "
            "captureTime fileFormat"
        )
        if file.has("Adobe_images", "masterImage"):
            for row in file.rows(
                "Adobe_images", columns, "WHERE masterImage IS NOT NULL"
            ):
                copies[row["masterImage"]].append(row)

        for row in file.rows("Adobe_images", columns):
            if row["masterImage"] is not None:
                continue
            origin = files.get(row["rootFile"])
            if origin is None or not origin["baseName"]:
                continue
            if row["fileFormat"] == "VIDEO":
                self.notes.left["videos"] += 1
                continue
            id_ = row["id_local"]
            record = PhotoRecord(**vars(self._version(row)))
            words: list[str] = []
            for tag in keywords.get(id_, []):
                # As in the files of Lightroom, "Oslo" also brings "Norway".
                words += reversed(tree_paths(self._keywords, tag))
            record.keywords = clean_keywords(words)
            record.description = clean_text(captions.get(id_))
            versions = [self._version(copy) for copy in copies.get(id_, [])]
            record.copies = [version for version in versions if not version.is_empty]
            of_copies = [
                album for c in copies.get(id_, []) for album in [c["id_local"]]
            ]
            for image in (id_, *of_copies):
                for album in albums.get(image, []):
                    if self._albums.get(album):
                        record.albums.append(self._albums[album])
            record.albums = list(dict.fromkeys(record.albums))
            year = str(row["captureTime"] or "")[:4]
            record.year = int(year) if year.isdecimal() else None

            root, folder = self._folders.get(origin["folder"], ("", ""))
            self.notes.folders[root.rstrip("/")] += 1
            stem = f"{root}{folder}{origin['baseName']}"
            extension = origin["extension"] or ""
            yield CatalogPhoto(f"{stem}.{extension}", record)
            # RAW and JPEG can be one photo there. The edits are those of the RAW file.
            for other in str(origin["sidecarExtensions"] or "").split(","):
                other = other.strip()
                if other.lower() in _JPEG and extension.lower() not in _JPEG:
                    partner = PhotoRecord.from_json(record.to_json())
                    partner.edits, partner.edits_of = {}, None
                    partner.orientation, partner.copies = None, []
                    yield CatalogPhoto(f"{stem}.{other}", partner)

    def _version(self, row: Any) -> Version:
        rating = number(row["rating"])
        pick = number(row["pick"]) or 0
        settings = self._settings(row["id_local"])
        return Version(
            rating=int(rating) if rating and rating > 0 else None,
            label=clean_text(row["colorLabels"]),
            pick=1 if pick > 0 else -1 if pick < 0 else 0,
            edits_of="adobe" if settings else None,
            edits=settings,
            orientation=ORIENTATIONS.get(row["orientation"] or ""),
        )

    def _settings(self, image: Any) -> dict[str, Any]:
        for row in self._file.rows(
            "Adobe_imageDevelopSettings",
            "text",
            "WHERE rowid = ?",
            tuple(self._develop.get(image, [])[:1]) or (None,),
        ):
            if not isinstance(row["text"], str):
                return {}
            try:
                settings = read_table(row["text"])
            except LuaError:
                self.notes.left["unreadable"] += 1
                return {}
            self.notes.left.update(adobe.left_behind(settings))
            return adobe.used_settings(settings)
        return {}
