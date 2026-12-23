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

from . import edit_models

T = TypeVar("T")

MAX_FILL_BYTES = 8 * 1024 * 1024
MAX_FILL_SIDE = 1024

_SIDE = 1024
_MEAN = np.array([0.485, 0.456, 0.406], np.float32)
_STD = np.array([0.229, 0.224, 0.225], np.float32)
#: How sure the model has to be for the brightest and the darkest value of a mask.
_LIMIT = 8.0
#: What the model saw in the last photos, 17 MB each. Further clicks are fast then.
_KEEP_PHOTOS = 3

# One after another, as each takes several cores and up to 1 GB.
_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="object-tools")
_seen: OrderedDict[str, list[np.ndarray]] = OrderedDict()


async def _run(job: Callable[..., T], *args: Any) -> T:
    return await asyncio.get_running_loop().run_in_executor(_worker, job, *args)


def _session(name: str):
    # Takes a while to load, and most processes never need it.
    import onnxruntime

    options = onnxruntime.SessionOptions()
    # Leaves room for requests and photos.
    options.intra_op_num_threads = max(1, (os.cpu_count() or 2) // 2)
    # Gives the memory back. Loading a model again takes less than a second.
    options.enable_cpu_mem_arena = False
    if f"{name}_data" in edit_models.FILES:
        edit_models.path_of(f"{name}_data")
    return onnxruntime.InferenceSession(
        str(edit_models.path_of(name)), options, providers=["CPUExecutionProvider"]
    )


def _look_at(preview: Path) -> list[np.ndarray]:
    with Image.open(preview) as file:
        image = file.convert("RGB").resize((_SIDE, _SIDE), Image.Resampling.BILINEAR)
    pixels = (np.asarray(image, np.float32) / 255 - _MEAN) / _STD
    batch = pixels.transpose(2, 0, 1)[None]
    return _session("vision_encoder.onnx").run(None, {"pixel_values": batch})


def _decode(
    seen: list[np.ndarray], points: np.ndarray, labels: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    session = _session("prompt_encoder_mask_decoder.onnx")
    inputs = {f"image_embeddings.{index}": part for index, part in enumerate(seen)}
    inputs |= {
        "input_points": points,
        "input_labels": labels,
        "input_boxes": np.zeros((1, 0, 4), np.float32),
    }
    scores, masks = session.run(["iou_scores", "pred_masks"], inputs)
    return scores[0, 0], masks[0, 0]


def _find(
    key: str, preview: Path, points: Sequence[tuple[float, float, bool]]
) -> tuple[list[float], list[bytes]]:
    seen = _seen.pop(key, None) or _look_at(preview)
    _seen[key] = seen
    while len(_seen) > _KEEP_PHOTOS:
        _seen.popitem(last=False)
    places = np.array([[[[x, y] for x, y, _ in points]]], np.float32) * _SIDE
    labels = np.array([[[int(keep) for *_, keep in points]]], np.int64)
    scores, masks = _decode(seen, places, labels)
    values = (np.clip(masks / _LIMIT, -1, 1) + 1) * 127.5
    return (
        [float(score) for score in scores],
        [mask.tobytes() for mask in values.round().astype(np.uint8)],
    )


async def find_object(
    key: str, preview: Path, points: Sequence[tuple[float, float, bool]]
) -> tuple[list[float], list[bytes]]:
    """What is at the points, as three masks from a part to the whole, with scores.

    `key` names the content of `preview`. Points are fractions of the photo, and say if
    they belong to the object. Each mask has 256 x 256 values for the whole photo, and
    its edge is at 127.5.
    """
    return await _run(_find, key, preview, points)


def _fill(png: bytes) -> bytes:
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
    (result,) = _session("migan.onnx").run(None, inputs)
    with BytesIO() as target:
        filled = Image.fromarray(result[0].transpose(1, 2, 0))
        filled.save(target, "PNG", compress_level=1)
        return target.getvalue()


async def fill(png: bytes) -> bytes:
    """The image, with its transparent places filled from what is around them.

    Raises ValueError if the image cannot be used.
    """
    return await _run(_fill, png)
