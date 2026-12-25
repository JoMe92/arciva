"""What a helper calculates. The same code as on the server, so the same photos."""

from __future__ import annotations

import os
from collections.abc import Callable
from pathlib import Path
from typing import Any, NamedTuple
from uuid import UUID

import arciva_imaging

from backend.app import photo_owner, schemas
from backend.app.constants import RAW_EXTENSIONS
from backend.app.decoding import pool
from backend.app.services import helpers, photo_scan, raw_development, shared_work
from backend.app.services import creation_film, export_jobs, makings, photo_merges
from backend.app.services import recognition_models, renderings
from backend.app.services.derivatives import DERIVATIVE_SIZES, RAW_PREVIEW_VARIANT

#: What developing one photo of 45 megapixels needs, with its previews.
_MEMORY_FOR_ONE = 3 * 1024**3
_CORES_FOR_ONE = 4
_MOST_AT_ONCE = 4


class Result(NamedTuple):
    answer: dict[str, Any]
    #: Written next to the files of the work.
    files: tuple[str, ...] = ()


def develop(folder: Path, details: dict[str, Any]) -> Result:
    source = folder / "original"
    suffix = str(details.get("suffix", "")).lower()
    if suffix in RAW_EXTENSIONS:
        # Some programs look at it to choose the format.
        source = source.rename(source.with_suffix(suffix))
    picture = folder / "picture"
    photo = raw_development.develop_file(
        source, picture if picture.is_file() else None, int(details["turn"])
    )
    files = {RAW_PREVIEW_VARIANT: photo.whole[0]}
    files.update(zip(DERIVATIVE_SIZES, (data for data, *_ in photo.smaller)))
    for name, data in files.items():
        (folder / name).write_bytes(data)
    answer = {
        "width": photo.width,
        "height": photo.height,
        "pixel_hash": photo.pixel_hash,
    }
    return Result(answer, tuple(files))


def render(folder: Path, details: dict[str, Any]) -> Result:
    images = folder / "images"
    images.mkdir()
    for name in details["images"]:
        (folder / f"{name}.png").rename(images / f"{name}.png")
    source = folder / "original"
    source = source.rename(source.with_suffix(str(details["suffix"]).lower()))
    export_jobs.render_image(
        source,
        folder / renderings.RESULT,
        schemas.ExportJobSettings(**details["settings"]),
        details["edits"],
        int(details["turn"]),
        images,
        int(details["metadata_bytes"]),
        folder / renderings.TABLE if details["table"] else None,
    )
    return Result({}, (renderings.RESULT,))


def combine(folder: Path, details: dict[str, Any]) -> Result:
    target = folder / makings.RESULT
    working = folder / "working"
    working.mkdir()
    if details["task"] == makings.FILM:
        document = schemas.CreationDocument.model_validate(details["document"])
        photos = {
            item.asset_id: folder / str(item.asset_id)
            for page in document.pages
            for item in page.items
            if isinstance(item, schemas.CreationPhoto)
        }
        *_, film = creation_film.write_film(document, photos, working, "film")
        film.path.replace(target)
    else:
        sources = []
        for number, photo in enumerate(details["photos"]):
            path = folder / f"photo-{number}"
            path = path.rename(path.with_suffix(photo["suffix"]))
            sources.append((photo["name"], path, int(photo["turn"]), photo["focal"]))
        kind, shape = details["kind"], details["shape"]
        photo_merges.merge_files(sources, kind, shape, working, target)
    return Result({}, (makings.RESULT,))


def recognize(folder: Path, details: dict[str, Any]) -> Result:
    settings = photo_scan.ScanSettings(
        things=bool(details["things"]), people=bool(details["people"])
    )
    seen = photo_scan.look_at_file(folder / "picture", settings)
    return Result(shared_work.write_seen(seen))


def _nothing() -> None:
    pass


class Work(NamedTuple):
    run: Callable[[Path, dict[str, Any]], Result]
    at_once: int
    #: Frees memory after a while without work.
    rest: Callable[[], None] = _nothing


def calculate(work: Work, folder: Path, details: dict[str, Any]) -> Result:
    # Older servers do not say whose photo it is.
    owner = details.get("owner")
    with photo_owner.photos_of(UUID(owner) if owner else None):
        return work.run(folder, details)


def memory_bytes() -> int:
    """0 if the system does not tell."""
    if os.name == "nt":
        import ctypes

        class Status(ctypes.Structure):
            _fields_ = [
                ("length", ctypes.c_ulong),
                ("load", ctypes.c_ulong),
                *((name, ctypes.c_ulonglong) for name in "abcdefg"),
            ]

        status = Status()
        status.length = ctypes.sizeof(Status)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
        return int(status.a)
    try:
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    except (OSError, ValueError, AttributeError):
        return 0


def photos_at_once(cores: int, memory: int) -> int:
    fits = min(cores // _CORES_FOR_ONE, memory // _MEMORY_FOR_ONE, _MOST_AT_ONCE)
    return max(1, fits)


def all_work() -> dict[str, Work]:
    """Prepares this process for it."""
    at_once = photos_at_once(os.cpu_count() or 1, memory_bytes())
    pool.develop_at_once(at_once)
    return {
        helpers.DEVELOP: Work(develop, at_once),
        # Somebody waits for these, so they do not wait for all others.
        helpers.RENDER: Work(render, max(1, at_once // 2)),
        # Each takes all cores and up to 1.5 GB.
        helpers.COMBINE: Work(combine, 1),
        # The models take turns anyway, as each of them uses several cores.
        helpers.RECOGNIZE: Work(recognize, 1, recognition_models.release),
    }


def limit_pixels(megapixels: int) -> None:
    arciva_imaging.limit_pixels(megapixels * 1_000_000)
