"""Finding out from its content how a photo has to be turned to be upright.

The model is https://huggingface.co/DuarteBarbosa/deep-image-orientation-detection
(MIT license). It runs on this computer, so no photo leaves it. Without its file,
photos stay as they are.
"""

from __future__ import annotations

import asyncio
import logging
import os
import threading
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from typing import Any, Callable, Mapping, Sequence
from uuid import UUID

import numpy as np
from PIL import Image
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..db import SessionLocal
from ..storage import PosixStorage
from . import model_sessions, videos
from .derivatives import MEDIUM_VARIANT, find_file, find_preview
from .turning import turn_photos

logger = logging.getLogger("arciva.upright")

# Below this, the model is often wrong. Photos of the ground have no clear top.
MIN_CONFIDENCE = 0.85

_RESIZED = 416
_INPUT = 384
_MEAN = np.array([0.485, 0.456, 0.406], np.float32)
_STD = np.array([0.229, 0.224, 0.225], np.float32)
# By quarters of a full turn, clockwise.
_TURNS = {
    1: Image.Transpose.ROTATE_270,
    2: Image.Transpose.ROTATE_180,
    3: Image.Transpose.ROTATE_90,
}

# One photo at a time, as each takes several cores.
_lock = threading.Lock()
# The AI looks at new photos as well, and must not turn one a second time.
_checking = asyncio.Lock()

POLL_SECONDS = 5


def model_path() -> Path:
    default = Path(__file__).resolve().parents[3] / "models" / "orientation.onnx"
    return Path(os.environ.get("ORIENTATION_MODEL_PATH") or default)


def is_available() -> bool:
    # Unlike `Path.is_file`, this is also false for a folder that nobody may open.
    return os.path.isfile(model_path())


@lru_cache(maxsize=1)
def _session(path: Path):
    return model_sessions.on_processor(path, keep_memory=True)


def _scores(image: Image.Image) -> np.ndarray:
    """How likely it is that the image needs 0, 1, 2 or 3 quarters, clockwise."""
    resized = image.resize((_RESIZED, _RESIZED), Image.Resampling.BILINEAR)
    margin = (_RESIZED - _INPUT) // 2
    end = margin + _INPUT
    pixels = np.asarray(resized.crop((margin, margin, end, end)), np.float32) / 255
    batch = ((pixels - _MEAN) / _STD).transpose(2, 0, 1)[None]
    session = _session(model_path())
    logits = session.run(None, {session.get_inputs()[0].name: batch})[0][0]
    exp = np.exp(logits - logits.max())
    return exp / exp.sum()


def find_turn(source: Path | bytes, wanted: Sequence[int] = (1, 2, 3)) -> int:
    """Quarters, clockwise, that make a photo upright. 0 if that is not certain.

    The model takes seconds on a small computer, so it only answers as often as needed:
    a turn that is not one of those ``wanted`` is not worth finding.
    """
    with Image.open(BytesIO(source) if isinstance(source, bytes) else source) as file:
        image = file.convert("RGB")
    with _lock:
        total = _scores(image)
        if total[0] >= MIN_CONFIDENCE:
            return 0
        # The answers have to agree when the photo is shown in all four ways.
        for asked, (quarters, transpose) in enumerate(_TURNS.items(), start=1):
            # Even if all answers to come were certain, it could not be enough.
            if total[list(wanted)].max() + 4 - asked < 4 * MIN_CONFIDENCE:
                return 0
            total = total + np.roll(_scores(image.transpose(transpose)), quarters)
    best = int(total.argmax())
    return best if best in wanted and total[best] / 4 >= MIN_CONFIDENCE else 0


def _notes_orientation(metadata: Mapping[str, Any] | None) -> bool:
    return any(key.split(":")[-1] == "Orientation" for key in metadata or {})


def may_lie_on_its_side(
    size: tuple[int, int], metadata: Mapping[str, Any] | None
) -> bool:
    """Whether the content of a new photo has to say how it was held.

    Cameras note the orientation, and their sensors are wide, so only a wide photo
    without that note can lie on its side.
    """
    width, height = size
    return width > height and not _notes_orientation(metadata)


async def was_edited(db: AsyncSession, asset_id: UUID) -> bool:
    """Whoever edited a photo has looked at it, so it should stay that way."""
    edits = await db.scalars(
        select(models.MetadataState.edits)
        .join(
            models.ProjectAsset,
            models.ProjectAsset.id == models.MetadataState.link_id,
        )
        .where(models.ProjectAsset.asset_id == asset_id)
    )
    return any(edits)


async def turn_unchecked(db: AsyncSession, asset: models.Asset) -> None:
    """Turn a photo upright, unless this was looked at before or the user did it."""
    if not is_available() or not asset.width or not asset.height:
        return
    async with _checking:
        await db.refresh(asset, ["turn"])
        if asset.turn is not None:
            return
        quarters = 0
        if may_lie_on_its_side((asset.width, asset.height), asset.metadata_json):
            storage = PosixStorage.from_env()
            file = find_file(asset, MEDIUM_VARIANT, storage) or find_preview(
                asset, storage
            )
            if file is None:
                return
            # A photo that is upside down is so rare that the model is more likely to
            # be wrong.
            try:
                quarters = await asyncio.to_thread(find_turn, file[1], (1, 3))
            except Exception:  # It just stays as it is.
                logger.exception("turn_unchecked: asset=%s failed", asset.id)
                return
        await db.refresh(asset, ["turn"])
        if asset.turn is not None:
            return
        if quarters:
            await turn_photos(db, [asset.id], quarters, user_id=asset.user_id)
        else:
            asset.turn = 0
            await db.commit()


async def check_next() -> bool:
    """Look at one of the photos that were just imported. False if there is none."""
    asset = models.Asset
    async with SessionLocal() as db:
        photo = await db.scalar(
            select(asset)
            .where(asset.turn_due.is_(True), asset.status == models.AssetStatus.READY)
            .limit(1)
        )
        if photo is None:
            return False
        asset_id = photo.id
        try:
            if not await was_edited(db, asset_id):
                await turn_unchecked(db, photo)
        except Exception:
            # It stays as it is. Trying the same photo for ever helps nobody.
            logger.exception("check_next: asset=%s failed", asset_id)
            await db.rollback()
        await db.execute(
            update(asset)
            .where(asset.id == asset_id)
            # Nothing that open pages show has changed by this.
            .values(turn_due=None, changed_at=asset.changed_at)
            .execution_options(synchronize_session=False, include_deleted=True)
        )
        await db.commit()
    return True


async def check_forever(is_quiet: Callable[[], bool]) -> None:
    """Runs beside the jobs of the worker. An import takes twice as long with it."""
    while True:
        busy = False
        try:
            busy = is_quiet() and is_available() and await check_next()
        except Exception:
            logger.exception("check_forever: next attempt follows")
        if not busy:
            await asyncio.sleep(POLL_SECONDS)


async def find_turns(
    db: AsyncSession, asset_ids: Sequence[UUID], *, user_id: UUID
) -> dict[UUID, int]:
    """The photos that are not upright as they are shown now, with their quarters."""
    storage = PosixStorage.from_env()
    assets = await db.scalars(
        select(models.Asset).where(
            models.Asset.id.in_(asset_ids),
            models.Asset.user_id == user_id,
            models.Asset.status == models.AssetStatus.READY,
        )
    )
    turns: dict[UUID, int] = {}
    for asset in assets.all():
        if not asset.sha256 or videos.supports(asset.original_filename):
            continue
        file = find_file(asset, MEDIUM_VARIANT, storage) or find_preview(asset, storage)
        if file is None:
            continue
        try:
            quarters = await asyncio.to_thread(find_turn, file[1])
        except OSError as exc:
            logger.warning("find_turns: asset=%s failed: %s", asset.id, exc)
            continue
        if quarters:
            turns[asset.id] = quarters
    return turns
