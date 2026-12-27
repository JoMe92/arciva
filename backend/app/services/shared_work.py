"""What helpers get for each kind of work, and what may come back from them.

The computers belong to the owner, but their answers are checked as if they did not: a
helper that was taken over must not be able to change more than the photo it works on.
"""

from __future__ import annotations

import asyncio
import math
import re
import shutil
from collections.abc import Awaitable, Callable, Sequence
from datetime import timedelta
from pathlib import Path
from typing import Any, NamedTuple
from uuid import UUID

import numpy as np
from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import ColumnElement, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, photo_owner, schemas
from ..originals import OriginalLost, OriginalsUnavailable
from ..storage import PosixStorage, has_content
from . import helpers, leases, photo_scan, raw_development, recognition_models
from . import makings, renderings, thing_kinds
from .derivatives import DERIVATIVE_SIZES, RAW_PREVIEW_VARIANT
from .leases import Held
from .photo_scan import Look, ScanSettings, Seen
from .raw_development import Developed

#: A JPEG with all pixels of the largest cameras.
MAX_FILE_BYTES = 400 * 1024 * 1024
_FOLDER = "helpers"


class WrongResult(ValueError):
    """The text is shown to the owner."""


class Task(NamedTuple):
    """What a helper needs to know, and the files it may read."""

    details: dict[str, Any]
    files: dict[str, Path]


# --- files that come back ---


def folder_of(lease_id: UUID) -> Path:
    return PosixStorage.from_env().uploads / _FOLDER / lease_id.hex


def delete_files(lease_id: UUID) -> None:
    shutil.rmtree(folder_of(lease_id), ignore_errors=True)


def delete_other_files(known: Sequence[UUID]) -> None:
    """Of helpers that disappeared while they sent something."""
    kept = {lease_id.hex for lease_id in known}
    folder = PosixStorage.from_env().uploads / _FOLDER
    if folder.is_dir():
        for path in folder.iterdir():
            if path.name not in kept:
                shutil.rmtree(path, ignore_errors=True)


def _read_picture(path: Path) -> tuple[bytes, int, int]:
    try:
        with Image.open(path, formats=["JPEG"]) as image:
            width, height = image.size
        return path.read_bytes(), width, height
    except FileNotFoundError as exc:
        raise WrongResult("A picture is missing.") from exc
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise WrongResult("A picture cannot be read.") from exc


# --- developing ---


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class _DevelopedAnswer(_Strict):
    width: int = Field(ge=1, le=100_000)
    height: int = Field(ge=1, le=100_000)
    pixel_hash: str | None = Field(pattern=r"^[0-9a-f]{64}$")


async def _develop_task(db: AsyncSession, held: Held) -> Task | None:
    try:
        source = await raw_development.source_of(db, held.subject_id, seconds=0)
    except OriginalLost:
        await leases.leave_to_server(db, held, "The original is missing.")
        return None
    if source is None:
        await leases.give_back(db, held)
        return None
    if not await asyncio.to_thread(source.original.is_file):
        await leases.leave_to_server(db, held, "The original is missing.")
        return None
    files = {"original": source.original}
    if source.picture:
        files["picture"] = source.picture
    details = {"turn": source.turn, "suffix": source.original.suffix}
    return Task(photo_owner.noted(details, source.user_id), files)


def _read_developed(folder: Path, answer: dict[str, Any], turn: int) -> Developed:
    found = _DevelopedAnswer.model_validate(answer)
    whole = _read_picture(folder / RAW_PREVIEW_VARIANT)
    smaller = []
    for name, side in DERIVATIVE_SIZES.items():
        picture = _read_picture(folder / name)
        if max(picture[1:]) > side:
            raise WrongResult("A picture has the wrong size.")
        smaller.append(picture)
    size = whole[1:] if turn % 2 == 0 else whole[:0:-1]
    if size != (found.width, found.height):
        raise WrongResult("The size of the photo is wrong.")
    return Developed(found.width, found.height, found.pixel_hash, whole, smaller)


async def _store_developed(held: Held, answer: dict[str, Any]) -> bool:
    turn = int(held.details["turn"])
    photo = await asyncio.to_thread(_read_developed, folder_of(held.id), answer, turn)
    return await raw_development.store(held, turn, photo)


# --- recognising ---

_Box = tuple[float, float, float, float]
_MAX_VECTOR = 4096


class _SeenAnswer(_Strict):
    kind: str
    label: str | None = Field(max_length=40)
    score: float | None = Field(ge=0, le=1)
    box: _Box
    look: list[float] | None = Field(max_length=_MAX_VECTOR)
    face_box: _Box | None
    face: list[float] | None = Field(max_length=_MAX_VECTOR)
    face_clear: bool


class _LookAnswer(_Strict):
    seen: list[_SeenAnswer] = Field(max_length=100)


#: Length of the vectors of each model.
_LENGTHS = {"look": 768, "face": 128}


def _vector(numbers: list[float] | None, name: str) -> np.ndarray | None:
    if numbers is None:
        return None
    vector = np.array(numbers, np.float32)
    if len(vector) != _LENGTHS[name] or not math.isclose(
        float(np.linalg.norm(vector)), 1, abs_tol=0.05
    ):
        raise WrongResult("A vector is wrong.")
    return vector


def _checked_box(box: _Box | None) -> recognition_models.Box | None:
    if box is None:
        return None
    if any(not -0.01 <= value <= 1.01 for value in box):
        raise WrongResult("A place in the photo is wrong.")
    x, y, width, height = (min(1.0, max(0.0, value)) for value in box)
    return x, y, width, height


def _read_seen(answer: dict[str, Any]) -> list[Seen]:
    seen = []
    for one in _LookAnswer.model_validate(answer).seen:
        kind = thing_kinds.kind_of(one.label) if one.label else thing_kinds.WHOLE
        if one.kind != kind:
            raise WrongResult("An unknown kind of thing.")
        seen.append(
            Seen(
                one.kind,
                one.label,
                one.score,
                _checked_box(one.box) or (0, 0, 1, 1),
                _vector(one.look, "look"),
                _checked_box(one.face_box),
                _vector(one.face, "face"),
                one.face_clear,
            )
        )
    return seen


def write_seen(seen: list[Seen]) -> dict[str, Any]:
    """The other direction, for the helper."""

    def numbers(vector: np.ndarray | None) -> list[float] | None:
        return None if vector is None else [round(float(v), 7) for v in vector]

    return {
        "seen": [
            {
                **one._asdict(),
                "score": None if one.score is None else float(one.score),
                "box": [float(v) for v in one.box],
                "face_box": one.face_box and [float(v) for v in one.face_box],
                "look": numbers(one.look),
                "face": numbers(one.face),
                "face_clear": bool(one.face_clear),
            }
            for one in seen
        ]
    }


async def _look_task(db: AsyncSession, held: Held) -> Task | None:
    look = await photo_scan.prepare(db, held)
    if look is None:
        return None
    if look.file is None:
        # Nothing to look at. The server notes it, without any helper.
        await photo_scan.store(held, look, None)
        return None
    details = {
        "things": look.settings.things,
        "people": look.settings.people,
        "quarters": look.quarters,
    }
    return Task(details, {"picture": look.file})


async def _store_look(held: Held, answer: dict[str, Any]) -> bool:
    seen = await asyncio.to_thread(_read_seen, answer)
    known = held.details
    settings = ScanSettings(things=known["things"], people=known["people"])
    return await photo_scan.store(held, Look(None, settings, known["quarters"]), seen)


# --- rendering for an export ---


async def _render_task(db: AsyncSession, held: Held) -> Task | None:
    files = await renderings.input_files(db, held)
    if files is None:
        await leases.give_back(db, held)
        return None
    if not all([await asyncio.to_thread(has_content, path) for path in files.values()]):
        await leases.leave_to_server(db, held, "A file is missing.")
        return None
    return Task(await renderings.details_of(db, held), files)


async def _store_rendered(held: Held, answer: dict[str, Any]) -> bool:
    _Strict.model_validate(answer)
    result = folder_of(held.id) / renderings.RESULT
    output = schemas.ExportOutputFormat(held.details["settings"]["output_format"])
    if not result.is_file():
        raise WrongResult("The photo is missing.")
    if not await asyncio.to_thread(renderings.is_picture, result, output):
        raise WrongResult("The photo cannot be read.")
    return await renderings.store(held, result)


# --- films and merged photos ---


async def _making_task(db: AsyncSession, held: Held) -> Task | None:
    files = await makings.input_files(db, held)
    if files is None:
        await leases.give_back(db, held)
        return None
    if not all([await asyncio.to_thread(path.is_file) for path in files.values()]):
        await leases.leave_to_server(db, held, "A file is missing.")
        return None
    return Task(await makings.details_of(db, held), files)


async def _store_made(held: Held, answer: dict[str, Any]) -> bool:
    _Strict.model_validate(answer)
    result = folder_of(held.id) / makings.RESULT
    if not result.is_file():
        raise WrongResult("The result is missing.")
    if not await asyncio.to_thread(makings.is_result, result, held.details["task"]):
        raise WrongResult("The result cannot be read.")
    return await makings.store(held, result)


# --- all kinds ---


async def _always() -> bool:
    return True


class Kind(NamedTuple):
    waiting: leases.Waiting
    subject: ColumnElement[UUID]
    #: Whether there is any use in asking now.
    is_possible: Callable[[], Awaitable[bool]]
    prepare: Callable[[AsyncSession, Held], Awaitable[Task | None]]
    store: Callable[[Held, dict[str, Any]], Awaitable[bool]]
    #: Names of the files that may come back.
    results: tuple[str, ...] = ()
    #: Whatever takes longer is given to others.
    longest: timedelta = leases.LONGEST


KINDS = {
    helpers.DEVELOP: Kind(
        raw_development.waiting,
        models.Asset.id,
        raw_development.originals_are_there,
        _develop_task,
        _store_developed,
        (RAW_PREVIEW_VARIANT, *DERIVATIVE_SIZES),
    ),
    helpers.RECOGNIZE: Kind(
        photo_scan.waiting,
        models.PhotoScan.asset_id,
        _always,
        _look_task,
        _store_look,
    ),
    helpers.RENDER: Kind(
        renderings.waiting,
        models.Rendering.id,
        renderings.is_possible,
        _render_task,
        _store_rendered,
        (renderings.RESULT,),
    ),
    helpers.COMBINE: Kind(
        makings.waiting,
        models.Making.id,
        renderings.is_possible,
        _making_task,
        _store_made,
        (makings.RESULT,),
        # A film of a quarter of an hour, on an old computer.
        timedelta(hours=2),
    ),
}

#: One request at a time. Otherwise all would try to take the same photo first.
_handing_out = asyncio.Lock()


async def hand_out(
    db: AsyncSession, kind: str, helper_id: UUID
) -> tuple[Held, Task] | None:
    """The next work for a helper, or None if there is nothing now."""
    work = KINDS[kind]
    if not await work.is_possible():
        return None
    async with _handing_out:
        for _ in range(100):
            held = await leases.take(
                db,
                kind,
                work.waiting,
                work.subject,
                helper_id,
                longest=work.longest,
            )
            if held is None:
                return None
            try:
                task = await work.prepare(db, held)
            except OriginalsUnavailable:
                # It comes from home, and is handed out with the next request.
                await leases.give_back(db, held)
                return None
            if task is None:
                # Done without a helper.
                continue
            held = await leases.describe(db, held, task.details)
            await db.commit()
            return held, task
    return None


async def original_at_home(
    db: AsyncSession, held: Held, task: Task
) -> schemas.AtHome | None:
    """So that a helper beside the storage does not load what it has already."""
    if "original" not in task.files:
        return None
    asset_id = held.subject_id
    if held.kind == helpers.RENDER:
        asset_id = select(models.Rendering.asset_id).where(
            models.Rendering.id == held.subject_id
        )
        asset_id = asset_id.scalar_subquery()
    copy, agent = models.HomeCopy, models.StorageAgent
    found = await db.scalar(
        select(copy)
        .join(agent, agent.id == copy.agent_id)
        .where(
            agent.is_main.is_(True),
            copy.asset_id == asset_id,
            copy.problem.is_(None),
            copy.target.is_(None),
        )
    )
    if found is None:
        return None
    return schemas.AtHome(key=found.key, size=found.size, sha256=found.sha256)


async def input_file(db: AsyncSession, held: Held, name: str) -> Path | None:
    """Looked up again, as the photo can be moved while somebody works on it."""
    if held.kind == helpers.DEVELOP:
        source = await raw_development.source_of(db, held.subject_id)
        if source is None:
            return None
        return {"original": source.original, "picture": source.picture}.get(name)
    if held.kind == helpers.RENDER:
        return (await renderings.input_files(db, held) or {}).get(name)
    if held.kind == helpers.COMBINE:
        return (await makings.input_files(db, held) or {}).get(name)
    asset = await db.get(models.Asset, held.subject_id)
    if asset is None or name != "picture":
        return None
    file = photo_scan.find_preview(asset, PosixStorage.from_env())
    return file[1] if file else None


async def take_result(held: Held, answer: dict[str, Any]) -> bool:
    """Stores what a helper found. Raises ``WrongResult``."""
    try:
        return await KINDS[held.kind].store(held, answer)
    except ValidationError as exc:
        field = re.sub(r"[^\w. ]", "", ".".join(map(str, exc.errors()[0]["loc"])))
        raise WrongResult(f"The answer has a mistake: {field}") from exc
