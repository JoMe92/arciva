from __future__ import annotations

import asyncio
import logging
import subprocess
import textwrap
from pathlib import Path
from typing import Sequence
from uuid import UUID

from .. import models, schemas
from ..constants import EMBEDDED_RAW_EXTENSIONS, RAW_EXTENSIONS, VIDEO_EXTENSIONS
from ..exiftool import FILE_NAME_OPTIONS, NO_CONSOLE, OWN_TAGS
from ..imaging import _get_exiftool_cmd
from ..storage import PosixStorage

logger = logging.getLogger("arciva.annotations")


def _resolve_asset_path(asset: models.Asset, storage: PosixStorage) -> Path | None:
    if asset.storage_uri:
        try:
            path = storage.path_from_key(asset.storage_uri)
        except ValueError:
            path = None
        if path and path.exists():
            return path
    if asset.sha256:
        ext = Path(asset.original_filename or "").suffix or ".bin"
        candidate = storage.originals / f"{asset.sha256}{ext.lower()}"
        if candidate.exists():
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
    options = [*FILE_NAME_OPTIONS, "-overwrite_original"]
    target = path
    if sidecar is not None and sidecar.exists():
        # Only the given values change. Others, like a description, stay.
        target = sidecar
    elif sidecar is not None:
        options += ["-o", str(sidecar)]
    lines = [*options, *arguments, str(target)]
    # Every line is an argument, so a line break in one would start another.
    if any("\n" in line or "\r" in line for line in lines):
        logger.warning("annotations: line break in the arguments path=%s", path)
        return False
    try:
        # The arguments go in as UTF-8, whatever the encoding of the system is.
        subprocess.run(
            [*_get_exiftool_cmd(), *OWN_TAGS, "-@", "-"],
            input="\n".join(lines).encode(),
            check=True,
            capture_output=True,
            creationflags=NO_CONSOLE,
        )
        return True
    except FileNotFoundError:
        logger.warning("annotations: exiftool missing path=%s", path)
        return False
    except subprocess.CalledProcessError as exc:
        logger.warning("annotations: exiftool failed path=%s error=%s", path, exc)
        return False


def _write_annotations_sync(
    path: Path,
    state: models.MetadataState | None,
    description: str | None = None,
    opinion: schemas.AiOpinion | None = None,
) -> None:
    arguments = _state_arguments(state) if state else []
    if description:
        arguments.append(f"-XMP-dc:Description={' '.join(description.split())}")
    if opinion:
        arguments += _opinion_arguments(opinion)
    if not arguments:
        return
    sidecar = sidecar_path(path)
    if not _should_use_sidecar(path):
        if _write_with_exiftool(path, arguments, sidecar=None):
            return
        logger.info("annotations: falling back to sidecar for %s", path.name)
    elif _write_with_exiftool(path, arguments, sidecar=sidecar):
        return
    # Without exiftool. An existing file may say more than this one would.
    if state and not sidecar.exists():
        sidecar.write_text(_render_sidecar_xml(state), encoding="utf-8")


async def write_photo_metadata(
    asset: models.Asset,
    state: models.MetadataState | None,
    description: str | None,
    opinion: schemas.AiOpinion | None = None,
) -> None:
    """Write what is given into the file of a photo: the rating, a description, and why
    the AI suggests a rating."""
    path = _resolve_asset_path(asset, PosixStorage.from_env())
    if path:
        await asyncio.to_thread(
            _write_annotations_sync, path, state, description, opinion
        )


async def write_annotations_for_assets(
    items: Sequence[tuple[models.Asset, models.MetadataState]],
) -> None:
    if not items:
        return
    storage = PosixStorage.from_env()
    processed: set[UUID] = set()
    tasks: list[asyncio.Task[None]] = []
    for asset, state in items:
        if asset.id in processed:
            continue
        processed.add(asset.id)
        path = _resolve_asset_path(asset, storage)
        if not path:
            logger.warning("annotations: missing source path for asset=%s", asset.id)
            continue
        tasks.append(asyncio.to_thread(_write_annotations_sync, path, state))

    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)
