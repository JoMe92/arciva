"""One-off portrait masks. No face descriptors, names or library index are needed."""

from io import BytesIO
from pathlib import Path
from typing import NamedTuple

import arciva_imaging
import numpy as np
from PIL import Image, ImageChops, ImageDraw

from . import object_tools, recognition_models
from .model_sessions import Stop
from .recognition_models import Box, Face

_SIDE = 256
# Bound the work and the answer for a group photo on a small server.
_MAX_PEOPLE = 6
_EDGE = 1280

# Closed contours in MediaPipe's face mesh, in drawing order.
# https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/python/solutions/face_mesh_connections.py
_EYES = (
    (33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246),
    (263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466),
)
_BROWS = (
    (46, 53, 52, 65, 55, 107, 66, 105, 63, 70),
    (276, 283, 282, 295, 285, 336, 296, 334, 293, 300),
)
_LIPS = (
    61,
    146,
    91,
    181,
    84,
    17,
    314,
    405,
    321,
    375,
    291,
    409,
    270,
    269,
    267,
    0,
    37,
    39,
    40,
    185,
)
_MOUTH = (
    78,
    95,
    88,
    178,
    87,
    14,
    317,
    402,
    318,
    324,
    308,
    415,
    310,
    311,
    312,
    13,
    82,
    81,
    80,
    191,
)


class Portrait(NamedTuple):
    box: Box
    parts: dict[str, bytes]


def _predict(stop: Stop, name: str, image: Image.Image) -> list[np.ndarray]:
    stop.check()
    model = object_tools.open_model(name)
    batch = np.asarray(image, np.float32)[None] / 255
    return stop.run(model, None, {model.get_inputs()[0].name: batch})


def _landmarks(stop: Stop, photo: Image.Image, face: Face) -> np.ndarray | None:
    """Level the eyes for the model, then map its points back into the upright photo."""
    size = np.array(photo.size)
    x, y, w, h = face.box
    center = np.array([x + w / 2, y + h / 2]) * size
    side = max(w * photo.width, h * photo.height) * 1.5
    direction = (face.points[1] - face.points[0]) * size
    length = np.linalg.norm(direction)
    if length < 2:
        return None
    cos, sin = direction / length
    matrix = np.array([[cos, -sin], [sin, cos]]) * (side / _SIDE)
    shift = center - matrix @ np.full(2, _SIDE / 2)
    crop = photo.transform(
        (_SIDE, _SIDE),
        Image.Transform.AFFINE,
        tuple(np.column_stack((matrix, shift)).ravel()),
        Image.Resampling.BILINEAR,
    )
    mesh, presence, _ = _predict(stop, "portrait_landmarks.onnx", crop)
    # The presence output is a logit. Zero corresponds to a probability of 0.5.
    if presence.item() <= 0 or not np.isfinite(mesh).all():
        return None
    return mesh.reshape(478, 3)[:, :2] @ matrix.T + shift


def _owners(faces: list[Face], size: tuple[int, int], labels: np.ndarray) -> np.ndarray:
    """The segmenter knows classes only. Split shared regions near each face.

    For clothing, measure from below the chin and give more weight to distance
    across the body. Work at the model's resolution even for a large group.
    """
    rows, cols = labels.shape
    col = (np.arange(cols, dtype=np.float32)[None, :] + 0.5) / cols
    row = (np.arange(rows, dtype=np.float32)[:, None] + 0.5) / rows
    width, height = size
    owners = np.zeros(labels.shape, np.int32)
    closest = np.full(labels.shape, np.inf, np.float32)
    for index, face in enumerate(faces):
        x, y, w, h = face.box
        dx = (col - x - w / 2) * width
        dy = (row - y - h / 2) * height
        below = dy - h * height * 1.5
        distance = dx**2 + np.where(
            labels == 4, np.where(below > 0, below * 0.3, below) ** 2, dy**2
        )
        owners[distance < closest] = index
        np.minimum(distance, closest, out=closest)
    return owners


def _labels(stop: Stop, photo: Image.Image, faces: list[Face]) -> np.ndarray:
    """Keep heads in a wide photo round. Squeezing them can turn hair into clothing."""

    def classify(tile: Image.Image) -> np.ndarray:
        (logits,) = _predict(stop, "portrait_parts.onnx", tile)
        return logits[0].argmax(axis=-1).astype(np.uint8)

    width = round(_SIDE * photo.width / photo.height)
    if width <= _SIDE * 1.25:
        return classify(photo.resize((_SIDE, _SIDE), Image.Resampling.BILINEAR))

    # In overlapping square views prefer the predictions nearest the view's centre.
    width = min(width, _SIDE * _MAX_PEOPLE)
    small = photo.resize((width, _SIDE), Image.Resampling.BILINEAR)
    starts = set()
    for face in faces:
        x, _, w, _ = face.box
        left = round((x + w / 2) * width - _SIDE / 2)
        starts.add(max(0, min(left, width - _SIDE)))
    labels = np.zeros((_SIDE, width), np.uint8)
    distance = np.abs(np.arange(_SIDE) - _SIDE / 2)
    best = np.full(width, _SIDE)
    for left in sorted(starts):
        tile = classify(small.crop((left, 0, left + _SIDE, _SIDE)))
        view = slice(left, left + _SIDE)
        nearer = distance < best[view]
        np.copyto(labels[:, view], tile, where=nearer)
        best[view] = np.minimum(best[view], distance)
    # A coat can extend past a face-centred square, even at the edge of a panorama.
    missing = best == _SIDE
    if missing.any():
        whole = classify(photo.resize((_SIDE, _SIDE), Image.Resampling.BILINEAR))
        fallback = Image.fromarray(whole).resize(small.size, Image.Resampling.NEAREST)
        labels[:, missing] = np.asarray(fallback)[:, missing]
    return labels


def _regions(
    stop: Stop, photo: Image.Image, faces: list[Face], chosen: list[int]
) -> tuple[dict[str, Image.Image], np.ndarray]:
    """Sharpen the large regions against edges of the photo just once for all faces."""
    labels = _labels(stop, photo, [faces[i] for i in chosen])
    owners = _owners(faces, photo.size, labels)
    # The native filter needs the same frame and dimensions as its masks.
    guide = BytesIO()
    photo.save(guide, "JPEG", quality=95)
    regions = {}
    for kind, label in (("face", 3), ("hair", 1), ("clothing", 4)):
        stop.check()
        pixels = labels == label
        if pixels.sum() < 12:
            continue
        mask = Image.fromarray(pixels.astype(np.uint8) * 255).resize(
            photo.size, Image.Resampling.BILINEAR
        )
        refined = arciva_imaging.refine_mask(
            guide.getvalue(), mask.tobytes(), max(2, round(max(photo.size) * 0.006))
        )
        regions[kind] = Image.frombytes("L", photo.size, refined)
    return regions, owners


def _details(size: tuple[int, int], points: np.ndarray) -> dict[str, Image.Image]:
    """Draw at double size to retain subpixel edges of lips and eyelids."""

    def shape(*contours: tuple[int, ...]) -> Image.Image:
        mask = Image.new("L", (size[0] * 2, size[1] * 2))
        draw = ImageDraw.Draw(mask)
        for indices in contours:
            draw.polygon((points[list(indices)] * 2).ravel().tolist(), fill=255)
        return mask.resize(size, Image.Resampling.BOX)

    return {
        "eyes": shape(*_EYES),
        "brows": shape(*_BROWS),
        "lips": shape(_LIPS),
        "mouth": shape(_MOUTH),
    }


def _person(
    size: tuple[int, int],
    regions: dict[str, Image.Image],
    owned: np.ndarray,
    points: np.ndarray,
) -> dict[str, bytes]:
    area = Image.fromarray(owned.astype(np.uint8) * 255).resize(
        size, Image.Resampling.BILINEAR
    )
    masks = {kind: ImageChops.multiply(mask, area) for kind, mask in regions.items()}
    details = _details(size, points)
    # No teeth or open mouth in the lips, and no eyes, brows or mouth in the skin.
    if "face" in masks:
        for kind in ("eyes", "brows", "lips"):
            masks["face"] = ImageChops.subtract(masks["face"], details[kind])
    details["lips"] = ImageChops.subtract(details["lips"], details.pop("mouth"))
    masks.update(details)
    result = {}
    for kind in ("face", "eyes", "brows", "lips", "hair", "clothing"):
        mask = masks.get(kind)
        if mask is None or np.count_nonzero(np.asarray(mask) >= 128) < 6:
            continue
        with BytesIO() as data:
            mask.save(data, "PNG", compress_level=3)
            result[kind] = data.getvalue()
    return result


def _find(stop: Stop, preview: Path) -> list[Portrait]:
    stop.check()
    with Image.open(preview) as file:
        file.thumbnail((_EDGE, _EDGE), Image.Resampling.BILINEAR)
        photo = file.convert("RGB")
    faces = recognition_models.find_faces(photo)
    if not faces:
        return []
    chosen = sorted(
        range(len(faces)), key=lambda i: faces[i].box[2] * faces[i].box[3], reverse=True
    )[:_MAX_PEOPLE]
    people = []
    regions = None
    for index in sorted(chosen, key=lambda i: faces[i].box[0]):
        stop.check()
        points = _landmarks(stop, photo, faces[index])
        if points is None:
            continue
        if regions is None:
            regions, owners = _regions(stop, photo, faces, chosen)
        person = _person(photo.size, regions, owners == index, points)
        if person:
            people.append(Portrait(faces[index].box, person))
    return people


async def find(preview: Path) -> list[Portrait]:
    """One set of full-frame grayscale PNG masks per visible face."""
    return await object_tools.run_job(_find, preview)
