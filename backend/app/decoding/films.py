"""Reads videos with FFmpeg. Only for the processes of `child.py`."""

from __future__ import annotations

import io
from typing import BinaryIO

import av

#: Those of the endings that Arciva accepts. FFmpeg looks at the content and reads
#: hundreds of others, in whose rarely used code most errors are found.
_FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,mpegvideo,asf"
#: Many videos begin with a black or blurred picture.
_SKIPPED_SECONDS = 1
_JPEG_QUALITY = 90


def picture(file: BinaryIO, most_pixels: int) -> bytes:
    """An upright picture of the video."""
    with av.open(file, options={"format_whitelist": _FORMATS}) as video:
        stream = video.streams.video[0]
        if stream.width * stream.height > most_pixels:
            raise ValueError("the picture of the video is too large")
        length = (video.duration or 0) / av.time_base
        # To seek in a prepared WMV file can overwrite memory (CVE-2026-154752), and there
        # is no fixed FFmpeg for Python 3.11 yet.
        if length > 2 * _SKIPPED_SECONDS and video.format.name != "asf":
            video.seek(_SKIPPED_SECONDS * av.time_base)
        frame = next(video.decode(stream))
        image = frame.to_image()
        # Phones film on their side and note how to turn the video.
        if frame.rotation:
            image = image.rotate(frame.rotation, expand=True)
    buffer = io.BytesIO()
    image.convert("RGB").save(buffer, "JPEG", quality=_JPEG_QUALITY)
    return buffer.getvalue()
