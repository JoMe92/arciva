"""Finding an object in a photo and removing it, for devices that cannot do it.

Browsers with WebGPU use the same models, see frontend/src/features/workspace/models.
"""

from __future__ import annotations

import asyncio
import os
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from typing import Any, Callable, Sequence, TypeVar

import numpy as np
from PIL import Image

from . import edit_models, model_sessions, object_views
from .model_sessions import Stop

T = TypeVar("T")
#: Left, top, right and bottom, as fractions of the photo.
Box = tuple[float, float, float, float]

MAX_FILL_BYTES = 8 * 1024 * 1024
MAX_FILL_SIDE = 1024

#: Of the masks.
MASK_SIDE = 256

_SIDE = 1024
_MEAN = np.array([0.485, 0.456, 0.406], np.float32)
_STD = np.array([0.229, 0.224, 0.225], np.float32)
#: How sure the model has to be for the brightest and the darkest value of a mask.
_LIMIT = 8.0
#: What the model saw in the last photos, 17 MB each. More are on disk, `object_views`.
_KEEP_PHOTOS = 3

# One after another, as each takes several cores and up to 1 GB.
_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="object-tools")
_seen: OrderedDict[str, list[np.ndarray]] = OrderedDict()
#: Only for the thread of `_worker`. Who removes one thing often removes another.
_sessions: dict[str, Any] = {}
_KEEP_SECONDS = 120
_idle: asyncio.TimerHandle | None = None
#: Somebody waits for the result, so only one core is left for everything else.
_THREADS = max(1, (os.cpu_count() or 2) - 1)


async def run_job(job: Callable[..., T], *args: Any) -> T:
    """Share the memory budget and cancellation of all interactive model jobs."""
    global _idle
    try:
        return await model_sessions.run_until_left(_worker, job, *args)
    finally:
        if _idle:
            _idle.cancel()
        _idle = asyncio.get_running_loop().call_later(
            _KEEP_SECONDS, _worker.submit, _sessions.clear
        )


def open_model(name: str) -> Any:
    """Reuse a model until the last job has been idle for a while."""
    if name not in _sessions:
        if f"{name}_data" in edit_models.FILES:
            edit_models.path_of(f"{name}_data")
        _sessions[name] = model_sessions.on_processor(
            edit_models.path_of(name), threads=_THREADS
        )
    return _sessions[name]


def _look_at(stop: Stop, preview: Path, part: Box | None = None) -> list[np.ndarray]:
    with Image.open(preview) as file:
        width, height = file.size
        x0, y0, x1, y1 = part or (0, 0, 1, 1)
        box = (x0 * width, y0 * height, x1 * width, y1 * height)
        image = file.convert("RGB").resize(
            (_SIDE, _SIDE), Image.Resampling.BILINEAR, box=box
        )
    pixels = (np.asarray(image, np.float32) / 255 - _MEAN) / _STD
    batch = pixels.transpose(2, 0, 1)[None]
    return stop.run(open_model("vision_encoder.onnx"), None, {"pixel_values": batch})


def _view(
    stop: Stop, key: str, preview: Path, part: Box | None = None
) -> list[np.ndarray]:
    """What the model sees in a photo, or in a part of it."""
    whole = part is None
    name = key if whole else f"{key}/{part}"
    # A part belongs to one search. Only the whole photo is needed again and again.
    seen = _seen.pop(name, None) or (object_views.load(key) if whole else None)
    if seen is None:
        seen = _look_at(stop, preview, part)
        if whole:
            object_views.save(key, seen)
    _seen[name] = seen
    while len(_seen) > _KEEP_PHOTOS:
        _seen.popitem(last=False)
    return seen


def _decode(
    stop: Stop, seen: list[np.ndarray], points: np.ndarray, labels: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    session = open_model("prompt_encoder_mask_decoder.onnx")
    inputs = {f"image_embeddings.{index}": part for index, part in enumerate(seen)}
    inputs |= {
        "input_points": points,
        "input_labels": labels,
        "input_boxes": np.zeros((1, 0, 4), np.float32),
    }
    scores, masks = stop.run(session, ["iou_scores", "pred_masks"], inputs)
    return scores[0, 0], masks[0, 0]


def _find(
    stop: Stop,
    key: str,
    preview: Path,
    points: Sequence[tuple[float, float, bool]],
    box: Box | None = None,
    part: Box | None = None,
) -> tuple[list[float], list[bytes]]:
    seen = _view(stop, key, preview, part)
    # The model knows a box by two corners with labels of their own.
    corners = [(box[0], box[1], 2), (box[2], box[3], 3)] if box else []
    marks = [*corners, *points]
    places = np.array([[[[x, y] for x, y, _ in marks]]], np.float32) * _SIDE
    labels = np.array([[[int(label) for *_, label in marks]]], np.int64)
    scores, masks = _decode(stop, seen, places, labels)
    values = (np.clip(masks / _LIMIT, -1, 1) + 1) * 127.5
    return (
        [float(score) for score in scores],
        [mask.tobytes() for mask in values.round().astype(np.uint8)],
    )


async def find_object(
    key: str,
    preview: Path,
    points: Sequence[tuple[float, float, bool]],
    box: Box | None = None,
    part: Box | None = None,
) -> tuple[list[float], list[bytes]]:
    """What is at the points, as three masks from a part to the whole, with scores.

    `key` names the content of `preview`. Points are fractions of the photo, and say if
    they belong to the object, which a `box` can enclose. Each mask has 256 x 256 values
    for the whole photo and its edge is at 127.5. With a `part` of the photo, everything
    counts for that part only, so that a small object gets an exact mask.
    """
    return await run_job(_find, key, preview, points, box, part)


def _prepare(stop: Stop, key: str, preview: Path) -> None:
    _view(stop, key, preview)
    open_model("prompt_encoder_mask_decoder.onnx")


async def look_at(key: str, preview: Path) -> None:
    """Looks at a photo before somebody taps an object in it, as that takes longest."""
    await run_job(_prepare, key, preview)


def _fill(stop: Stop, png: bytes) -> bytes:
    try:
        with Image.open(BytesIO(png), formats=["PNG"]) as file:
            if max(file.size) > MAX_FILL_SIDE:
                raise ValueError("The image is too large.")
            pixels = np.asarray(file.convert("RGBA"))
    except (OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValueError("This is not a PNG image.") from exc
    keep = np.where(pixels[..., 3] < 128, 0, 255).astype(np.uint8)
    if keep.min():
        raise ValueError("Nothing is marked.")
    image = pixels[..., :3].transpose(2, 0, 1)[None]
    inputs = {"image": image, "mask": keep[None, None]}
    (result,) = stop.run(open_model("migan.onnx"), None, inputs)
    with BytesIO() as target:
        filled = Image.fromarray(result[0].transpose(1, 2, 0))
        filled.save(target, "PNG", compress_level=1)
        return target.getvalue()


async def fill(png: bytes) -> bytes:
    """The image, with its transparent places filled from what is around them.

    Raises ValueError if the image cannot be used.
    """
    return await run_job(_fill, png)
