"""Reads videos with FFmpeg. Only for the processes of `child.py`."""

from __future__ import annotations

import io
from typing import BinaryIO

import av

#: Many videos begin with a black or blurred picture.
_SKIPPED_SECONDS = 1
_JPEG_QUALITY = 90


def picture(file: BinaryIO, most_pixels: int) -> bytes:
    """An upright picture of the video."""
    with av.open(file) as video:
        stream = video.streams.video[0]
        if stream.width * stream.height > most_pixels:
            raise ValueError("the picture of the video is too large")
        length = (video.duration or 0) / av.time_base
        if length > 2 * _SKIPPED_SECONDS:
            video.seek(_SKIPPED_SECONDS * av.time_base)
        frame = next(video.decode(stream))
        image = frame.to_image()
        # Phones film on their side and note how to turn the video.
        if frame.rotation:
            image = image.rotate(frame.rotation, expand=True)
    buffer = io.BytesIO()
    image.convert("RGB").save(buffer, "JPEG", quality=_JPEG_QUALITY)
    return buffer.getvalue()
