from __future__ import annotations

import asyncio
import atexit
import logging
import re
import textwrap
from collections.abc import Iterable
from pathlib import Path
from uuid import UUID

from .. import models, photo_owner, schemas
from ..constants import EMBEDDED_RAW_EXTENSIONS, RAW_EXTENSIONS, VIDEO_EXTENSIONS
from ..exiftool import OWN_TAGS, ExifToolError, ExifToolPool
from ..imaging import _get_exiftool_cmd
from ..originals import OriginalsUnavailable
from ..storage import PosixStorage, has_content, placeholder

logger = logging.getLogger("arciva.annotations")

# Starting exiftool takes much longer than writing a rating.
_WRITER = ExifToolPool(lambda: [*_get_exiftool_cmd(), *OWN_TAGS], messages=True)
atexit.register(_WRITER.close)
_FAILED = re.compile(r"^Error|due to errors", re.MULTILINE)


def _resolve_asset_path(asset: models.Asset, storage: PosixStorage) -> Path | None:
    if asset.storage_uri:
        try:
            path = storage.place_of(asset.storage_uri)
        except ValueError:
            path = None
        except OriginalsUnavailable:
            # The database has the rating. The file gets it with the next change.
            return None
        # While a photo is imported, there is only its name. The import writes later.
        if path and (has_content(path) or placeholder(path).exists()):
            return path
    if asset.sha256:
        ext = Path(asset.original_filename or "").suffix or ".bin"
        candidate = storage.originals / f"{asset.sha256}{ext.lower()}"
        if has_content(candidate):
            return candidate
    return None


def _pick_label_value(state: models.MetadataState) -> str | None:
    if state.rejected:
        return "-1"
    if state.picked:
        return "1"
    return None


def _color_value(state: models.MetadataState) -> str | None:
    label_value = state.color_label
    if isinstance(label_value, models.ColorLabel):
        label = label_value.value
    elif isinstance(label_value, str):
        label = label_value
    else:
        label = "None"
    return None if not label or label == "None" else label


def _should_use_sidecar(path: Path) -> bool:
    ext = path.suffix.lower()
    if ext in EMBEDDED_RAW_EXTENSIONS:
        return False
    # Writing into a video would copy all of it.
    return ext in RAW_EXTENSIONS or ext in VIDEO_EXTENSIONS


def sidecar_path(path: Path) -> Path:
    return path.with_suffix(f"{path.suffix}.xmp")


def _render_sidecar_xml(state: models.MetadataState) -> str:
    rating_value = max(0, min(int(state.rating or 0), 5))
    pick_value = _pick_label_value(state)
    color_value = _color_value(state)

    entries: list[str] = []
    if rating_value:
        entries.append(f"<xmp:Rating>{rating_value}</xmp:Rating>")
    elif rating_value == 0:
        entries.append("<xmp:Rating>0</xmp:Rating>")
    if color_value:
        entries.append(f"<xmp:Label>{color_value}</xmp:Label>")
    if pick_value is not None:
        entries.append(f"<lr:Pick>{pick_value}</lr:Pick>")

    payload = "\n    ".join(entries)
    if not payload:
        payload = "<lr:Pick>0</lr:Pick>"

    return textwrap.dedent(
        f"""\
        <?xml version="1.0" encoding="UTF-8"?>
        <x:xmpmeta xmlns:x="adobe:ns:meta/">
          <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
            <rdf:Description rdf:about=""
                xmlns:xmp="http://ns.adobe.com/xap/1.0/"
                xmlns:lr="http://ns.adobe.com/lightroom/1.0/">
                {payload}
            </rdf:Description>
          </rdf:RDF>
        </x:xmpmeta>
        """
    ).strip()


def _state_arguments(state: models.MetadataState) -> list[str]:
    return [
        f"-XMP:Rating={max(0, min(int(state.rating or 0), 5))}",
        f"-XMP:Label={_color_value(state) or ''}",
        f"-XMP:PickLabel={_pick_label_value(state) or ''}",
        f"-XMP-arciva:RatingBasis={_basis_value(state)}",
    ]


_GIVEN_BY = {
    "ai": "Suggested by the AI and accepted",
    "assistant": "Given by the assistant",
}


def _basis_value(state: models.MetadataState) -> str:
    """Where the stars come from. Empty for those of the user, which removes it."""
    basis = state.rating_basis
    if not basis or not state.rating:
        return ""
    said = _GIVEN_BY[basis["by"]]
    return _one_line(f"{said}: {basis['reason']}" if basis.get("reason") else said)


def _one_line(text: str) -> str:
    return " ".join(text.split())


def _opinion_arguments(opinion: schemas.AiOpinion) -> list[str]:
    values: dict[str, object] = {
        "AiScore": opinion.score,
        "AiSuggestedStars": opinion.rating,
        "AiIntent": opinion.intent,
        "AiImprove": "; ".join(opinion.improve),
        "AiJudge": opinion.judge,
        "AiJudgedAt": opinion.judged_at and opinion.judged_at.isoformat(),
    }
    for part in opinion.parts:
        tag = f"Ai{part.name.capitalize()}"
        values |= {tag: part.score, f"{tag}Reason": part.reason}
    # An empty value removes what an earlier opinion said.
    return [
        f"-XMP-arciva:{tag}={_one_line(str('' if value is None else value))}"
        for tag, value in values.items()
    ]


def _write_with_exiftool(
    path: Path, arguments: list[str], *, sidecar: Path | None
) -> bool:
    options = ["-overwrite_original"]
    # Absolute, so that a name never looks like an option.
    source = target = path.absolute()
    if sidecar is not None:
        target = sidecar.absolute()
        if target.exists():
            # Only the given values change. Others, like a description, stay.
            source = target
        else:
            # The folder and the name of the photo, as in `sidecar_path`. exiftool has no
            # way to write a percent sign, so a name with one would become another.
            options += ["-o", "%d%F.xmp"]
    lines = [*options, *arguments, str(source)]
    # Every line is an argument, so a line break in one would start another.
    if any("\n" in line or "\r" in line for line in lines):
        logger.warning("annotations: line break in the arguments path=%s", path)
        return False
    try:
        answer = _WRITER.run(lines, reads=[source], writes=[target])
    except FileNotFoundError:
        logger.warning("annotations: exiftool missing path=%s", path)
        return False
    except (OSError, ExifToolError) as exc:
        logger.warning("annotations: exiftool failed path=%s error=%s", path, exc)
        return False
    said = answer.decode(errors="replace")
    if _FAILED.search(said):
        logger.warning("annotations: not written path=%s answer=%s", path, said)
        return False
    return True


def _is_there(path: Path) -> bool:
    """Not after a photo was deleted for good while its rating waited for exiftool.
    A file beside it would stay forever then, as nobody knows of it."""
    return path.exists() or placeholder(path).exists()


def _write_annotations_sync(
    path: Path,
    state: models.MetadataState | None,
    description: str | None = None,
    opinion: schemas.AiOpinion | None = None,
    *,
    beside: bool = False,
) -> None:
    """``beside`` leaves the photo alone, as another place has a copy of it."""
    arguments = _state_arguments(state) if state else []
    if description:
        arguments.append(f"-XMP-dc:Description={' '.join(description.split())}")
    if opinion:
        arguments += _opinion_arguments(opinion)
    if not arguments:
        return
    sidecar = sidecar_path(path)
    if not _is_there(path):
        return
    if beside and not path.exists() and not sidecar.exists():
        # The photo is not here, so there is nothing to begin with.
        empty = models.MetadataState(rating=0)
        sidecar.write_text(_render_sidecar_xml(state or empty), encoding="utf-8")
    if not beside and not _should_use_sidecar(path):
        if _write_with_exiftool(path, arguments, sidecar=None):
            return
        logger.info("annotations: falling back to sidecar for %s", path.name)
    elif _write_with_exiftool(path, arguments, sidecar=sidecar):
        return
    # Without exiftool. An existing file may say more than this one would.
    if state and _is_there(path) and not sidecar.exists():
        sidecar.write_text(_render_sidecar_xml(state), encoding="utf-8")


async def write_photo_metadata(
    asset: models.Asset,
    state: models.MetadataState | None,
    description: str | None,
    opinion: schemas.AiOpinion | None = None,
) -> None:
    """Write what is given into the file of a photo: the rating, a description, and why
    the AI suggests a rating."""
    storage = PosixStorage.from_env()
    path = _resolve_asset_path(asset, storage)
    if path:
        beside = storage.home.is_dir()
        with photo_owner.photos_of(asset.user_id):
            await asyncio.to_thread(
                _write_annotations_sync,
                *(path, state, description, opinion),
                beside=beside,
            )
        if beside:
            from . import home_files

            home_files.note_changed(storage, asset.id)


class _Later:
    """Writes one file after the other, so that nobody waits while rating photos."""

    #: The database has the ratings, so a stop must not take forever.
    STOP_SECONDS = 20

    def __init__(self) -> None:
        self._waiting: dict[UUID, tuple[models.Asset, models.MetadataState]] = {}
        self._task: asyncio.Task[None] | None = None

    def add(self, items: Iterable[tuple[models.Asset, models.MetadataState]]) -> None:
        # Only the last of several ratings counts.
        self._waiting.update((asset.id, (asset, state)) for asset, state in items)
        if self._waiting and (self._task is None or self._task.done()):
            self._task = asyncio.create_task(self._write())

    async def _write(self) -> None:
        while self._waiting:
            asset, state = self._waiting.pop(next(iter(self._waiting)))
            try:
                await write_photo_metadata(asset, state, None)
            except Exception:
                logger.exception("annotations: asset=%s not written", asset.id)

    async def finish(self) -> None:
        # If the writing was stopped, the others still wait. Otherwise the next import
        # would write them, even if it has no rating of its own.
        self.add(())
        if self._task is None or self._task.done():
            return
        await asyncio.wait([self._task], timeout=self.STOP_SECONDS)
        if self._waiting:
            logger.warning("annotations: files not written=%s", len(self._waiting))


_later = _Later()


def write_later(items: Iterable[tuple[models.Asset, models.MetadataState]]) -> None:
    """Write ratings into the files of photos, after the request."""
    _later.add(items)


async def finish_writing() -> None:
    """Before the process ends."""
    await _later.finish()
