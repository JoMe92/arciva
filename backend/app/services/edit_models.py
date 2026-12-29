"""The models for object selection, object removal and portrait masks.

They are loaded from Hugging Face the first time someone needs them, each at a fixed
version. Browsers get them from here, so a device never asks another server.

- SAM 2.1 Tiny finds objects (Apache-2.0),
  https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX
- MediaPipe Selfie Multiclass and Face Landmarker (Apache-2.0), converted to ONNX
  https://huggingface.co/senty-au/selfie_multiclass_256x256-ONNX
  https://huggingface.co/senty-au/face_landmarks_detector-ONNX
- MI-GAN fills gaps (MIT), https://huggingface.co/andraniksargsyan/migan
"""

from __future__ import annotations

from pathlib import Path

from ..deps import get_settings
from . import model_files
from .model_files import ModelFile, ModelUnavailable

__all__ = ["FILES", "ModelFile", "ModelUnavailable", "folder", "path_of"]

_SAM = (
    "https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/"
    "b9034919d2d898944252ac8984061e0efa48ed21/onnx"
)
_MIGAN = (
    "https://huggingface.co/andraniksargsyan/migan/resolve/"
    "406830d0fa60666da0071c342ad2fbc8f30c5c64"
)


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
    "portrait_parts.onnx": ModelFile(
        "https://huggingface.co/senty-au/selfie_multiclass_256x256-ONNX/resolve/"
        "6db8421a7150ac20558f2c24675078eb3a1a04d0/onnx/model.onnx",
        "35ec1ecd9ee7f85073c99c00020b7f6751b69506eeacf683bc8665f6117f85b0",
    ),
    "portrait_landmarks.onnx": ModelFile(
        "https://huggingface.co/senty-au/face_landmarks_detector-ONNX/resolve/"
        "337d58218b5b1cc597ca3c67360880b920f6ce7b/onnx/model.onnx",
        "7d6e82dee82a1dca5fbddb282b3cc74571833a530de317fc22ae325c3358beeb",
    ),
    "migan.onnx": ModelFile(
        f"{_MIGAN}/migan_pipeline_v2.onnx",
        "6f1f3530a1a2324b19752018ce756088b07973cda8d7d890034ace5c8a48c40b",
    ),
}


def folder() -> Path:
    settings = get_settings()
    return Path(settings.edit_models_dir or Path(settings.app_media_root) / "models")


def path_of(name: str) -> Path:
    """The file, loaded if it is not here yet. May take minutes."""
    return model_files.fetch(name, FILES[name], folder())
