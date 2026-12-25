"""Reads photos and a video in the finished image and copies tags, like the server.

The image gets new packages with every build. The processes that read photos may only
make the system calls that `decoding/sandbox.py` lists, and another C library can need
others. That shows in the image only, so `check.sh` runs this there.
"""

from __future__ import annotations

import logging
import os
import sys
from io import BytesIO
from pathlib import Path
from tempfile import mkdtemp

WORK = Path(mkdtemp())
os.environ |= {
    "APP_MEDIA_ROOT": str(WORK / "media"),
    "APP_DB_PATH": str(WORK / "app.db"),
    "LOGS_DIR": str(WORK / "logs"),
}
sys.path[:0] = ["/app", "/tests"]

import av  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402
from raw_files import dng  # noqa: E402

from backend.app.decoding.raw import RawDecoder  # noqa: E402
from backend.app.imaging import run_exiftool  # noqa: E402
from backend.app.services import modern_photos, upright, videos  # noqa: E402

COLOR = (200, 30, 30)


class _Messages(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.texts: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.texts.append(record.getMessage())


def _file(name: str, data: bytes) -> Path:
    path = WORK / name
    path.write_bytes(data)
    return path


def _video() -> bytes:
    buffer = BytesIO()
    with av.open(buffer, "w", format="mp4") as file:
        stream = file.add_stream("mpeg4", rate=10)
        context = stream.codec_context
        context.width, context.height, context.pix_fmt = 320, 240, "yuv420p"
        pixels = np.full((240, 320, 3), COLOR, np.uint8)
        for _ in range(30):
            file.mux(stream.encode(av.VideoFrame.from_ndarray(pixels, "rgb24")))
        file.mux(stream.encode())
    return buffer.getvalue()


def _is_red(picture: bytes, size: tuple[int, int]) -> bool:
    with Image.open(BytesIO(picture)) as image:
        middle = image.convert("RGB").getpixel((size[0] // 2, size[1] // 2))
        near = all(abs(a - b) < 20 for a, b in zip(middle, COLOR))
        return image.size == size and near


def _closed(folder: str) -> list[str]:
    """What this user cannot read, although it is a part of the program."""
    closed: list[str] = []
    for place, folders, files in os.walk(
        folder, onerror=lambda error: closed.append(str(error.filename))
    ):
        for name in folders + files:
            path = os.path.join(place, name)
            needed = os.R_OK | (os.X_OK if name in folders else 0)
            if not os.path.islink(path) and not os.access(path, needed):
                closed.append(path)
    return closed


def main() -> None:
    # The server runs as this user, and the build as root, who can read everything.
    assert os.getuid() == 1000, os.getuid()
    closed = [path for folder in ("/app", "/opt") for path in _closed(folder)]
    assert not closed, ("closed for the user of the server", closed[:10])

    messages = _Messages()
    logger = logging.getLogger("arciva.decoding")
    logger.setLevel(logging.INFO)
    logger.addHandler(messages)

    raw = _file("photo.dng", dng(np.full((600, 900, 3), 0.4)))
    found = RawDecoder().read(raw)
    assert (found.width, found.height) == (900, 600), found
    assert RawDecoder().develop(raw), "RAW"

    heic = Path("/tests/fixtures/heic/plain.heic")
    with Image.open(BytesIO(modern_photos.to_tiff(heic))) as photo:
        assert photo.size == (320, 240), photo.size
    assert _is_red(videos.picture(_file("video.mp4", _video())), (320, 240)), "video"

    for kind in ("raw", "pictures", "films"):
        protected = f"reads {kind} with limits, seccomp"
        assert protected in messages.texts, (protected, messages.texts)

    source, target = WORK / "source.jpg", WORK / "target.jpg"
    tags = Image.Exif()
    tags[271] = "Camera"
    Image.new("RGB", (64, 64)).save(source, exif=tags)
    Image.new("RGB", (64, 64)).save(target)
    copy = ["-overwrite_original", "-tagsFromFile", str(source), "-Make", str(target)]
    run_exiftool(copy, reads=[source], writes=[target])
    with Image.open(target) as photo:
        assert photo.getexif().get(271) == "Camera", "exiftool"
    name = ["-FileName", str(source)]
    assert b"source.jpg" in run_exiftool(name, reads=[source], writes=[])
    # All files that Arciva did not name stay closed.
    assert not run_exiftool(name, reads=[target], writes=[]), "exiftool opens any file"

    assert upright.is_available(), "this user cannot read the model"
    upright.find_turn(source)
    print("RAW, HEIC, video and tags: fine, and the protections are active")


if __name__ == "__main__":
    main()
