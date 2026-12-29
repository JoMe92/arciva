"""Small synthetic photos exercise the coordinate and mask contracts without models."""

from io import BytesIO
from pathlib import Path
from unittest.mock import Mock

import numpy as np
import pytest
from PIL import Image

from backend.app.services import portrait_masks as portraits
from backend.app.services import recognition_models
from backend.app.services.model_sessions import Stop, Stopped
from backend.app.services.recognition_models import Face


def _face(center: float) -> Face:
    return Face(
        (center - 0.1, 0.2, 0.2, 0.4),
        np.array([[center - 0.05, 0.35], [center + 0.05, 0.35]], np.float32),
        0.95,
    )


def _mesh() -> np.ndarray:
    mesh = np.zeros((478, 3), np.float32)

    def oval(indices: tuple[int, ...], x: int, y: int, w: int, h: int) -> None:
        angles = np.arange(len(indices)) * (2 * np.pi / len(indices))
        mesh[list(indices), 0] = x + w * np.cos(angles)
        mesh[list(indices), 1] = y + h * np.sin(angles)

    for index, center in enumerate((84, 172)):
        oval(portraits._EYES[index], center, 100, 17, 7)
        oval(portraits._BROWS[index], center, 80, 20, 6)
    oval(portraits._LIPS, 128, 172, 35, 18)
    oval(portraits._MOUTH, 128, 172, 27, 8)
    return mesh.reshape(1, 1, 1, -1)


def _png(data: bytes) -> np.ndarray:
    with Image.open(BytesIO(data)) as mask:
        assert mask.mode == "L"
        return np.asarray(mask)


@pytest.mark.asyncio
async def test_two_people(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    path = tmp_path / "pair.jpg"
    Image.new("RGB", (512, 256), "white").save(path)
    faces = [_face(0.75), _face(0.25)]
    monkeypatch.setattr(recognition_models, "find_faces", lambda photo: faces)
    tiles = []

    def predict(stop: Stop, name: str, image: Image.Image) -> list[np.ndarray]:
        assert image.size == (256, 256)
        if name == "portrait_landmarks.onnx":
            return [_mesh(), np.array([4]), np.zeros(1)]
        tiles.append(image)
        # Background around one head in each square view.
        scores = np.zeros((1, 256, 256, 6), np.float32)
        scores[0, :38, 40:210, 1] = 4
        scores[0, 38:160, 40:210, 3] = 4
        scores[0, 180:, :, 4] = 4
        return [scores]

    monkeypatch.setattr(portraits, "_predict", predict)
    first, second = await portraits.find(path)
    assert len(tiles) == 2
    for person, x in ((first, 128), (second, 384)):
        assert set(person.parts) == {
            "face",
            "eyes",
            "brows",
            "lips",
            "hair",
            "clothing",
        }
        masks = {kind: _png(data) for kind, data in person.parts.items()}
        for mask in masks.values():
            assert mask.shape == (256, 512)
            other = mask[:, 264:] if x == 128 else mask[:, :248]
            assert not other.any()
        assert masks["hair"][20, x] > 200
        assert masks["clothing"][220, x] > 200
        assert masks["face"][106, x] > 200
        for kind, y, dx in (("eyes", 86, 26), ("brows", 74, -26), ("lips", 121, 0)):
            assert masks[kind][y, x + dx] == 255
            assert masks["face"][y, x + dx] == 0
        # The inside of the mouth belongs to neither the lips nor the skin.
        assert masks["face"][129, x] == masks["lips"][129, x] == 0


def test_wide_coat(monkeypatch: pytest.MonkeyPatch) -> None:
    photo = Image.new("RGB", (512, 256))
    scores = np.zeros((1, 256, 256, 6), np.float32)
    scores[:, 190:, :, 4] = 4
    monkeypatch.setattr(portraits, "_predict", Mock(return_value=[scores]))
    labels = portraits._labels(Stop(), photo, [_face(0.5)])
    assert (labels[200] == 4).all()
    assert (labels[20] == 0).all()


def test_roll_and_presence(monkeypatch: pytest.MonkeyPatch) -> None:
    photo = Image.new("RGB", (300, 200))
    face = _face(0.5)._replace(points=np.array([[0.5, 0.2], [0.5, 0.5]]))
    mesh = np.zeros((478, 3))
    mesh[0] = [128, 128, 0]
    mesh[1] = [192, 128, 0]
    presence = np.array([1])
    monkeypatch.setattr(
        portraits, "_predict", Mock(return_value=[mesh, presence, None])
    )
    points = portraits._landmarks(Stop(), photo, face)
    assert points is not None
    np.testing.assert_allclose(points[:2], [(150, 80), (150, 110)])
    presence[0] = -1
    assert portraits._landmarks(Stop(), photo, face) is None


@pytest.mark.asyncio
async def test_no_faces_needs_no_parser(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "empty.jpg"
    Image.new("RGB", (1500, 750)).save(path)
    detect = Mock(return_value=[])
    monkeypatch.setattr(recognition_models, "find_faces", detect)
    predict = Mock()
    monkeypatch.setattr(portraits, "_predict", predict)
    assert await portraits.find(path) == []
    assert detect.call_args.args[0].size == (1280, 640)
    predict.assert_not_called()


def test_stopped_before_loading(tmp_path: Path) -> None:
    stop = Stop()
    stop.now()
    with pytest.raises(Stopped):
        portraits._find(stop, tmp_path / "missing.jpg")
