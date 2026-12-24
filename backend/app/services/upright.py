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
from typing import Any, Mapping, Sequence
from uuid import UUID

import numpy as np
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..storage import PosixStorage
from . import videos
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


def model_path() -> Path:
    default = Path(__file__).resolve().parents[3] / "models" / "orientation.onnx"
    return Path(os.environ.get("ORIENTATION_MODEL_PATH") or default)


def is_available() -> bool:
    return model_path().is_file()


@lru_cache(maxsize=1)
def _session(path: Path):
    # Takes a while to load, and most processes never need it.
    import onnxruntime

    options = onnxruntime.SessionOptions()
    # Leaves room for requests and other photos.
    options.intra_op_num_threads = max(1, (os.cpu_count() or 2) // 2)
    return onnxruntime.InferenceSession(
        str(path), options, providers=["CPUExecutionProvider"]
    )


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


def find_turn(source: Path | bytes) -> int:
    """Quarters, clockwise, that make a photo upright. 0 if that is not certain."""
    with Image.open(BytesIO(source) if isinstance(source, bytes) else source) as file:
        image = file.convert("RGB")
    with _lock:
        total = _scores(image)
        if total[0] >= MIN_CONFIDENCE:
            return 0
        # The answers have to agree when the photo is shown in all four ways.
        for quarters, transpose in _TURNS.items():
            total = total + np.roll(_scores(image.transpose(transpose)), quarters)
    best = int(total.argmax())
    return best if total[best] / 4 >= MIN_CONFIDENCE else 0


def _notes_orientation(metadata: Mapping[str, Any] | None) -> bool:
    return any(key.split(":")[-1] == "Orientation" for key in metadata or {})


async def turn_for_import(
    preview: bytes, size: tuple[int, int], metadata: Mapping[str, Any] | None
) -> int | None:
    """Quarters by which a new photo is turned without asking, ``None`` if unchecked.

    Stricter than `find_turn`: cameras note the orientation, and their sensors are
    wide, so only a wide photo without that note can lie on its side. A photo that is
    upside down is so rare that the model is more likely to be wrong.
    """
    width, height = size
    if not is_available():
        return None
    if width <= height or _notes_orientation(metadata):
        return 0
    try:
        quarters = await asyncio.to_thread(find_turn, preview)
    except Exception:  # An import must not fail because of this.
        logger.exception("turn_for_import: orientation not found")
        return None
    return quarters if quarters % 2 else 0


async def turn_unchecked(db: AsyncSession, asset: models.Asset) -> None:
    """What the import does for new photos, for one that was there before."""
    if asset.turn is not None or not asset.width or not asset.height:
        return
    storage = PosixStorage.from_env()
    file = find_file(asset, MEDIUM_VARIANT, storage) or find_preview(asset, storage)
    if file is None:
        return
    preview = await asyncio.to_thread(file[1].read_bytes)
    size = (asset.width, asset.height)
    quarters = await turn_for_import(preview, size, asset.metadata_json)
    if quarters:
        await turn_photos(db, [asset.id], quarters, user_id=asset.user_id)
    elif quarters == 0:
        await db.refresh(asset, ["turn"])
        if asset.turn is None:
            asset.turn = 0
            await db.commit()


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
