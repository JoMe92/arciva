"""Loads the files of models from Hugging Face the first time they are needed.

Each has a fixed version and a checksum, so nobody can replace a model unnoticed.
"""

from __future__ import annotations

import hashlib
import logging
import os
import threading
from collections import defaultdict
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import NamedTuple

import httpx

logger = logging.getLogger("arciva.models")


class ModelFile(NamedTuple):
    url: str
    sha256: str


class ModelUnavailable(Exception):
    """A model is not here and could not be loaded."""


_loading: defaultdict[str, threading.Lock] = defaultdict(threading.Lock)


def _download(name: str, file: ModelFile, target: Path) -> None:
    logger.info("model_files: loading %s", name)
    target.parent.mkdir(parents=True, exist_ok=True)
    found = hashlib.sha256()
    with NamedTemporaryFile(dir=target.parent, suffix=".part", delete=False) as part:
        try:
            with httpx.stream(
                "GET", file.url, follow_redirects=True, timeout=30
            ) as response:
                response.raise_for_status()
                for chunk in response.iter_bytes(1024 * 1024):
                    found.update(chunk)
                    part.write(chunk)
            if found.hexdigest() != file.sha256:
                raise ValueError("unexpected content")
            part.close()
            os.chmod(part.name, 0o644)
            os.replace(part.name, target)
        except BaseException:
            part.close()
            Path(part.name).unlink(missing_ok=True)
            raise


def fetch(name: str, file: ModelFile, folder: Path) -> Path:
    """The file, loaded if it is not here yet. May take minutes."""
    target = folder / name
    if target.is_file():
        return target
    with _loading[name]:
        if not target.is_file():
            try:
                _download(name, file, target)
            except (httpx.HTTPError, OSError, ValueError) as exc:
                logger.warning("model_files: %s not loaded: %s", name, exc)
                raise ModelUnavailable(name) from exc
    return target
