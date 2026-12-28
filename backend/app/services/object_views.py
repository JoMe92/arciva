"""What the model saw in the last photos, on disk.

Looking at a photo takes longest when an object is searched. It is the same for every
tap, the brush and the assistant, so it is kept until the photo is gone or others need
the room, also over a restart. Without the files, it is only calculated again.
"""

from __future__ import annotations

import logging
import os
import shutil
import zipfile
from pathlib import Path
from uuid import uuid4

import numpy as np

from ..storage import PosixStorage
from . import edit_models

logger = logging.getLogger("arciva.models")

#: 17 MB each, so 340 MB at most.
KEEP = 20
_SPARE_BYTES = 1024 * 1024 * 1024


def _file(key: str) -> Path:
    """`key` is the content of a photo and the name of its preview."""
    # Another version of the model sees something else.
    model = edit_models.FILES["vision_encoder.onnx"].sha256[:8]
    name = f"{key.replace('/', '-')}-{model}.npz"
    return PosixStorage.from_env().object_views / name


def load(key: str) -> list[np.ndarray] | None:
    file = _file(key)
    try:
        with np.load(file, allow_pickle=False) as parts:
            seen = [parts[name] for name in sorted(parts.files)]
        # The oldest ones go first, see `save`.
        os.utime(file)
    except FileNotFoundError:
        return None
    except (OSError, ValueError, EOFError, zipfile.BadZipFile):
        logger.warning("What was seen in a photo cannot be read, looking again")
        return None
    return seen or None


def save(key: str, seen: list[np.ndarray]) -> None:
    file = _file(key)
    unfinished = file.with_name(f"{uuid4().hex}.part")
    try:
        file.parent.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(file.parent).free < _SPARE_BYTES:
            return
        try:
            with unfinished.open("wb") as target:
                np.savez(target, **{f"part{i}": part for i, part in enumerate(seen)})
            unfinished.replace(file)
        finally:
            unfinished.unlink(missing_ok=True)
        _forget_the_oldest(file.parent)
    except OSError as exc:
        # The answer is there. Only the next search takes longer.
        logger.warning("What was seen in a photo cannot be kept: %s", exc.strerror)


def _forget_the_oldest(folder: Path) -> None:
    files = sorted(
        ((entry.stat().st_mtime, entry.path) for entry in os.scandir(folder)),
        reverse=True,
    )
    for _, path in files[KEEP:]:
        Path(path).unlink(missing_ok=True)
