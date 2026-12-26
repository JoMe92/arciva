"""The models that find people, animals and things, and that compare them.

They run on this computer, so no photo leaves it. All may be used freely:

- D-FINE-S finds 365 kinds of things (Apache-2.0),
  https://huggingface.co/onnx-community/dfine_s_obj365-ONNX
- SigLIP 2 ViT-B/16 turns a picture into a vector (Apache-2.0),
  https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX. Its other half
  does the same with words, in many languages, and both kinds of vectors compare.
- YuNet finds faces (MIT), https://huggingface.co/opencv/face_detection_yunet
- SFace turns a face into a vector (Apache-2.0),
  https://huggingface.co/opencv/face_recognition_sface
"""

from __future__ import annotations

import math
import re
import threading
from functools import lru_cache
from typing import NamedTuple, Sequence

import numpy as np
from PIL import Image

from . import edit_models, model_files, model_sessions, thing_kinds
from .model_files import ModelFile

_HUB = "https://huggingface.co"
FILES = {
    "find_things.onnx": ModelFile(
        f"{_HUB}/onnx-community/dfine_s_obj365-ONNX/resolve/"
        "a61e4cdfe4f9d3188a305d91e37dbf38688ffbb8/onnx/model.onnx",
        "372feaa33ac6ba67d7df8589628f6abc395b3c6981c4edc70dfcfe2949751120",
    ),
    "compare_things.onnx": ModelFile(
        f"{_HUB}/onnx-community/siglip2-base-patch16-224-ONNX/resolve/"
        "dedd1e35000301332db9d8d769b3c0f9d5af72ad/onnx/vision_model.onnx",
        "c0573e3f4140c3a7c4e9cc5912bd6b26a033b46a6a8e8af26cbea262b163bcad",
    ),
    # With small numbers, a quarter of the size.
    "read_words.onnx": ModelFile(
        f"{_HUB}/onnx-community/siglip2-base-patch16-224-ONNX/resolve/"
        "dedd1e35000301332db9d8d769b3c0f9d5af72ad/onnx/text_model_quantized.onnx",
        "3a0603d3a00c05a80a6ded4743c16aaac7b1e62cdcc7e362e7ce418659b96400",
    ),
    "split_words.model": ModelFile(
        f"{_HUB}/onnx-community/siglip2-base-patch16-224-ONNX/resolve/"
        "dedd1e35000301332db9d8d769b3c0f9d5af72ad/tokenizer.model",
        "61a7b147390c64585d6c3543dd6fc636906c9af3865a5548f27f31aee1d4c8e2",
    ),
    "find_faces.onnx": ModelFile(
        f"{_HUB}/opencv/face_detection_yunet/resolve/"
        "3cc26e7f1014a5ee5d74a42acee58bafc9d0a310/face_detection_yunet_2023mar.onnx",
        "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    ),
    "compare_faces.onnx": ModelFile(
        f"{_HUB}/opencv/face_recognition_sface/resolve/"
        "3d7082438a6e4551e840c9b2bb60b71e8da4b524/face_recognition_sface_2021dec.onnx",
        "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
    ),
}

#: Names of the vectors in the database. Those of different models do not compare.
LOOK_MODEL = "siglip2-b16-224"
FACE_MODEL = "sface-2021"

_WORD_FILES = ("read_words.onnx", "split_words.model")
#: The model learned from texts of this length, filled up with zeros.
_TEXT_LENGTH = 64
_END_OF_TEXT = 1

MIN_SCORE = 0.4
MIN_FACE_SCORE = 0.65

_DETECTOR_SIDE = 640
#: Of the longer side of a photo, how much a part has that is searched for faces.
_PART = 0.6
_LOOK_SIDE = 224
_FACE_SIDE = 112
#: Where eyes, nose and corners of the mouth are in the pictures SFace learned from.
_FACE_POINTS = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    np.float32,
)

#: One after another, as each takes several cores.
_lock = threading.Lock()
#: Searches do not wait for the photos the worker looks at.
_reading = threading.Lock()

Box = tuple[float, float, float, float]


class Found(NamedTuple):
    #: Left, top, width and height, as fractions of the picture.
    box: Box
    #: As the detector names it.
    label: str
    score: float


class Face(NamedTuple):
    box: Box
    #: Five points as fractions of the picture.
    points: np.ndarray
    score: float


def load_all() -> None:
    """Loads all files now, which may take minutes. Raises ``ModelUnavailable``."""
    for name, file in FILES.items():
        model_files.fetch(name, file, edit_models.folder())


def _open(name: str, *, for_photos: bool = True):
    path = model_files.fetch(name, FILES[name], edit_models.folder())
    if for_photos:
        return model_sessions.open_for_photos(path)
    return model_sessions.on_processor(path)


@lru_cache(maxsize=None)
def _session(name: str):
    return _open(name)


@lru_cache(maxsize=1)
def _reader() -> tuple:
    """Apart from the other models, as searches keep it for a while."""
    import sentencepiece

    path = model_files.fetch(
        "split_words.model", FILES["split_words.model"], edit_models.folder()
    )
    splitter = sentencepiece.SentencePieceProcessor(model_file=str(path))
    return splitter, _open("read_words.onnx", for_photos=False)


def release() -> None:
    """Gives about 600 MB back while there is nothing to do."""
    _session.cache_clear()


def _run(name: str, value: np.ndarray) -> dict[str, np.ndarray]:
    with _lock:
        session = _session(name)
        names = [output.name for output in session.get_outputs()]
        results = session.run(None, {session.get_inputs()[0].name: value})
    return dict(zip(names, results))


def overlap(a: Box, b: Box) -> float:
    """Shared part of the area that both cover together."""
    width = min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0])
    height = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    if width <= 0 or height <= 0:
        return 0.0
    shared = width * height
    return shared / (a[2] * a[3] + b[2] * b[3] - shared)


def _clipped(left: float, top: float, right: float, bottom: float) -> Box:
    left, top = max(0.0, left), max(0.0, top)
    return left, top, min(1.0, right) - left, min(1.0, bottom) - top


def find_things(image: Image.Image) -> list[Found]:
    """Everything the detector is sure enough of, the most certain first."""
    resized = image.resize((_DETECTOR_SIDE,) * 2, Image.Resampling.BILINEAR)
    pixels = np.asarray(resized, np.float32).transpose(2, 0, 1)[None] / 255
    result = _run("find_things.onnx", pixels)
    scores = 1 / (1 + np.exp(-result["logits"][0]))
    # The first class stands for nothing.
    scores[:, 0] = 0
    labels, best = scores.argmax(1), scores.max(1)
    found: list[Found] = []
    for index in np.argsort(-best):
        if best[index] < MIN_SCORE:
            break
        x, y, width, height = (float(v) for v in result["pred_boxes"][0, index])
        box = _clipped(x - width / 2, y - height / 2, x + width / 2, y + height / 2)
        if box[2] <= 0 or box[3] <= 0:
            continue
        label = thing_kinds.DETECTED[labels[index]]
        # It often names the same car as a car and as an SUV.
        group = thing_kinds.group_of(label)
        if any(
            overlap(box, other.box)
            > (0.6 if thing_kinds.group_of(other.label) == group else 0.85)
            for other in found
        ):
            continue
        found.append(Found(box, label, float(best[index])))
    return found


def _normalized(vectors: np.ndarray) -> np.ndarray:
    lengths = np.linalg.norm(vectors, axis=-1, keepdims=True)
    return vectors / np.maximum(lengths, 1e-9)


def cut_out(image: Image.Image, box: Box, margin: float = 0.05) -> Image.Image:
    """The part of the picture with a little of what is around it."""
    left, top, width, height = box
    parts = _clipped(
        left - width * margin,
        top - height * margin,
        left + width * (1 + margin),
        top + height * (1 + margin),
    )
    x, y = round(parts[0] * image.width), round(parts[1] * image.height)
    right = max(x + 1, round((parts[0] + parts[2]) * image.width))
    bottom = max(y + 1, round((parts[1] + parts[3]) * image.height))
    return image.crop((x, y, right, bottom))


def describe(image: Image.Image) -> np.ndarray:
    """What a picture looks like: 768 numbers, of length 1 together."""
    resized = image.resize((_LOOK_SIDE,) * 2, Image.Resampling.BICUBIC)
    pixels = np.asarray(resized, np.float32).transpose(2, 0, 1)[None] / 127.5 - 1
    result = _run("compare_things.onnx", pixels)
    return _normalized(result["pooler_output"][0])


def can_read_words() -> bool:
    """The files are here, so that no search has to wait for them."""
    return all((edit_models.folder() / name).is_file() for name in _WORD_FILES)


def load_word_files() -> None:
    """May take minutes. Raises ``ModelUnavailable``."""
    for name in _WORD_FILES:
        model_files.fetch(name, FILES[name], edit_models.folder())


def describe_words(text: str) -> np.ndarray:
    """What a picture with this content looks like, to compare with ``describe``."""
    # The model only knows small letters without punctuation.
    text = " ".join(re.sub(r"[^\w\s]", " ", text.lower()).split())
    with _reading:
        splitter, session = _reader()
        pieces = splitter.encode(text)[: _TEXT_LENGTH - 1] + [_END_OF_TEXT]
        pieces += [0] * (_TEXT_LENGTH - len(pieces))
        names = [output.name for output in session.get_outputs()]
        results = session.run(
            None, {session.get_inputs()[0].name: np.array([pieces], np.int64)}
        )
    return _normalized(dict(zip(names, results))["pooler_output"][0])


def release_words() -> None:
    """Gives the memory for searches back."""
    with _reading:
        _reader.cache_clear()


def find_faces(image: Image.Image) -> list[Face]:
    """Faces with their five points, the most certain first."""
    scale = _DETECTOR_SIDE / max(image.size)
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    canvas = Image.new("RGB", (_DETECTOR_SIDE,) * 2)
    canvas.paste(image.resize(size, Image.Resampling.BILINEAR))
    # This model expects blue first and values up to 255.
    pixels = np.asarray(canvas, np.float32)[..., ::-1].transpose(2, 0, 1)[None]
    result = _run("find_faces.onnx", np.ascontiguousarray(pixels))
    size_array = np.array(size, np.float32)
    candidates: list[Face] = []
    for stride in (8, 16, 32):
        side = _DETECTOR_SIDE // stride
        sure = np.clip(result[f"cls_{stride}"][0, :, 0], 0, 1)
        sure = np.sqrt(sure * np.clip(result[f"obj_{stride}"][0, :, 0], 0, 1))
        for index in np.flatnonzero(sure >= MIN_FACE_SCORE):
            cell = np.array([index % side, index // side], np.float32)
            place = result[f"bbox_{stride}"][0, index]
            center = (cell + place[:2]) * stride / size_array
            half = np.exp(place[2:]) * stride / size_array / 2
            points = result[f"kps_{stride}"][0, index].reshape(5, 2)
            candidates.append(
                Face(
                    _clipped(*map(float, (*(center - half), *(center + half)))),
                    (points + cell) * stride / size_array,
                    float(sure[index]),
                )
            )
    return _best_faces(candidates)


def _best_faces(candidates: Sequence[Face]) -> list[Face]:
    faces: list[Face] = []
    for face in sorted(candidates, key=lambda face: -face.score):
        if face.box[2] <= 0 or face.box[3] <= 0:
            continue
        if all(overlap(face.box, other.box) < 0.3 for other in faces):
            faces.append(face)
    return faces


def _parts(length: int, side: int) -> list[int]:
    """Where parts of this length start, so that they overlap by a fifth or more."""
    if length <= side:
        return [0]
    count = math.ceil((length - side) / (side * 0.8)) + 1
    return [round(n * (length - side) / (count - 1)) for n in range(count)]


def find_all_faces(image: Image.Image) -> list[Face]:
    """Faces in the whole picture and in its parts.

    The model sees 640 pixels. Of faces narrower than 3 % of the photo it misses many,
    and in a part they are larger.
    """
    faces = find_faces(image)
    side = round(max(image.size) * _PART)
    if side <= _DETECTOR_SIDE:
        return faces
    whole = np.array(image.size, np.float32)
    for left in _parts(image.width, side):
        for top in _parts(image.height, side):
            right = min(image.width, left + side)
            bottom = min(image.height, top + side)
            size = np.array([right - left, bottom - top], np.float32) / whole
            start = np.array([left, top], np.float32) / whole
            for face in find_faces(image.crop((left, top, right, bottom))):
                x, y, width, height = face.box
                # Cut off at an edge inside the photo. Another part has all of it.
                if (
                    (left > 0 and x <= 0.01)
                    or (top > 0 and y <= 0.01)
                    or (right < image.width and x + width >= 0.99)
                    or (bottom < image.height and y + height >= 0.99)
                ):
                    continue
                box = (
                    float(start[0] + x * size[0]),
                    float(start[1] + y * size[1]),
                    float(width * size[0]),
                    float(height * size[1]),
                )
                faces.append(face._replace(box=box, points=face.points * size + start))
    return _best_faces(faces)


def _aligned(image: Image.Image, points: np.ndarray) -> Image.Image:
    """The face, turned and scaled so that its points are where SFace expects them."""
    source = points * np.array(image.size, np.float32)
    # The best turn, scale and shift that bring the wanted points to those in the photo
    # (Umeyama). Pillow asks for this direction.
    wanted, center = _FACE_POINTS, source.mean(0)
    middle = wanted.mean(0)
    a, b = wanted - middle, source - center
    along = float((a * b).sum())
    across = float((a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum())
    size = float((a**2).sum())
    cos, sin = along / size, across / size
    scale = float(np.hypot(cos, sin))
    if scale > 2:
        # Pillow reads single pixels, so a large face would become noisy.
        smaller = image.resize(
            (max(1, round(image.width / scale)), max(1, round(image.height / scale))),
            Image.Resampling.BOX,
        )
        return _aligned(smaller, points)
    shift = center - np.array(
        [cos * middle[0] - sin * middle[1], sin * middle[0] + cos * middle[1]]
    )
    return image.transform(
        (_FACE_SIDE, _FACE_SIDE),
        Image.Transform.AFFINE,
        (cos, -sin, float(shift[0]), sin, cos, float(shift[1])),
        Image.Resampling.BILINEAR,
    )


def describe_face(image: Image.Image, face: Face) -> np.ndarray:
    """Whose face it is: 128 numbers, of length 1 together."""
    box = cut_out(image, face.box, margin=0.5)
    # Only the part with the face, so that a large photo is not scaled as a whole.
    left = max(0.0, face.box[0] - face.box[2] * 0.5)
    top = max(0.0, face.box[1] - face.box[3] * 0.5)
    points = (
        face.points * np.array(image.size, np.float32)
        - np.array([round(left * image.width), round(top * image.height)], np.float32)
    ) / np.array(box.size, np.float32)
    aligned = _aligned(box, points)
    pixels = np.asarray(aligned, np.float32).transpose(2, 0, 1)[None]
    result = _run("compare_faces.onnx", pixels)
    return _normalized(next(iter(result.values()))[0])


def as_bytes(vector: Sequence[float] | np.ndarray) -> bytes:
    return np.asarray(vector, np.float32).astype(np.float16).tobytes()
