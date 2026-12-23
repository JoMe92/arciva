"""The files of the models that find and remove objects.

They are loaded from Hugging Face the first time someone needs them, each at a fixed
version. Browsers get them from here, so a device never asks another server.

- SAM 2.1 Tiny finds objects (Apache-2.0),
  https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX
- MI-GAN fills gaps (MIT), https://huggingface.co/andraniksargsyan/migan
"""

from __future__ import annotations

import hashlib
import logging
import os
import threading
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import NamedTuple

import httpx

from ..deps import get_settings

logger = logging.getLogger("arciva.edit_models")

_SAM = (
    "https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/"
    "b9034919d2d898944252ac8984061e0efa48ed21/onnx"
)
_MIGAN = (
    "https://huggingface.co/andraniksargsyan/migan/resolve/"
    "406830d0fa60666da0071c342ad2fbc8f30c5c64"
)


class ModelFile(NamedTuple):
    url: str
    sha256: str


# The names inside of the models refer to the files with `_data`. Processors are fast
# with the full numbers, graphics chips with the short ones (`fp16`).
FILES = {
    "vision_encoder.onnx": ModelFile(
        f"{_SAM}/vision_encoder.onnx",
        "4f30aacd3aaefbca81a0b7fe4c1fc96345570ea0a6f80ced599493d1b3be2e8c",
    ),
    "vision_encoder.onnx_data": ModelFile(
        f"{_SAM}/vision_encoder.onnx_data",
        "e83df9866a5afe68ea7f0f721f18f65137fc3acbf0da1c74e946d363e09c69cc",
    ),
    "prompt_encoder_mask_decoder.onnx": ModelFile(
        f"{_SAM}/prompt_encoder_mask_decoder.onnx",
        "874414704c5d686db7d206a35f6e15d26563d50c8c4468fccc6739bd7e491dcf",
    ),
    "prompt_encoder_mask_decoder.onnx_data": ModelFile(
        f"{_SAM}/prompt_encoder_mask_decoder.onnx_data",
        "e9874d900dd4134ed60eab1e97910327c2419e0b2954485d8fd6e7f1a1470f47",
    ),
    "vision_encoder_fp16.onnx": ModelFile(
        f"{_SAM}/vision_encoder_fp16.onnx",
        "7773e79d589dada8e1e630cc7eb18b17b2c5b4faeb1eaab5ebf9df618ecbd50a",
    ),
    "vision_encoder_fp16.onnx_data": ModelFile(
        f"{_SAM}/vision_encoder_fp16.onnx_data",
        "a4dd3759e9b6a476d991fb3493787992e78777e51462695e1bede71ae258103e",
    ),
    "prompt_encoder_mask_decoder_fp16.onnx": ModelFile(
        f"{_SAM}/prompt_encoder_mask_decoder_fp16.onnx",
        "00ac7200451f246e8307aa1a1648113f47dc45625738406403a0e6b86c69fc55",
    ),
    "prompt_encoder_mask_decoder_fp16.onnx_data": ModelFile(
        f"{_SAM}/prompt_encoder_mask_decoder_fp16.onnx_data",
        "027b457a53f5bd76bb401c59555448451d04b4eab6d2f6a6758406b40133ee2c",
    ),
    "migan.onnx": ModelFile(
        f"{_MIGAN}/migan_pipeline_v2.onnx",
        "6f1f3530a1a2324b19752018ce756088b07973cda8d7d890034ace5c8a48c40b",
    ),
}

_loading = {name: threading.Lock() for name in FILES}


class ModelUnavailable(Exception):
    """A model is not here and could not be loaded."""


def folder() -> Path:
    settings = get_settings()
    return Path(settings.edit_models_dir or Path(settings.app_media_root) / "models")


def _download(name: str, target: Path) -> None:
    file = FILES[name]
    logger.info("edit_models: loading %s", name)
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


def path_of(name: str) -> Path:
    """The file, loaded if it is not here yet. May take minutes."""
    target = folder() / name
    if target.is_file():
        return target
    with _loading[name]:
        if not target.is_file():
            try:
                _download(name, target)
            except (httpx.HTTPError, OSError, ValueError) as exc:
                logger.warning("edit_models: %s not loaded: %s", name, exc)
                raise ModelUnavailable(name) from exc
    return target
