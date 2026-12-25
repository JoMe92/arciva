"""Reads videos and music with FFmpeg. Only for the processes of `child.py`."""

from __future__ import annotations

import io
from collections.abc import Iterator
from fractions import Fraction
from itertools import chain
from typing import Any, BinaryIO

import av
from PIL import Image

from . import SOUND_RATE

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


def clip(
    file: BinaryIO,
    *,
    start: float,
    seconds: float,
    rate: int,
    place: tuple[int, int],
    fill: bool,
    most_pixels: int,
) -> Iterator[tuple[dict[str, Any], bytes]]:
    """Upright pictures of a part, `rate` of them for each second.

    They are as large as `place` needs them, and end where the video ends. A picture
    without data is the same as the one before.
    """
    with av.open(file) as video:
        stream = video.streams.video[0]
        if stream.width * stream.height > most_pixels:
            raise ValueError("the picture of the video is too large")
        stream.thread_type = "AUTO"
        begin = (stream.start_time or 0) * stream.time_base + Fraction(start)
        if start:
            video.seek(int(begin / stream.time_base), stream=stream)
        wanted = round(seconds * rate)
        sent = 0
        shown: av.VideoFrame | None = None
        new = False
        for frame in chain(video.decode(stream), [None]):
            at = None
            if frame is not None:
                if frame.pts is None:
                    continue
                at = (frame.pts * frame.time_base - begin) * rate
            # Every moment shows the last picture that began before it.
            while shown is not None and sent < wanted and (at is None or at > sent):
                yield _shown(shown, place, fill) if new else ({}, b"")
                new = False
                sent += 1
                if at is None:
                    break
            if sent >= wanted:
                return
            shown, new = frame, True


def _shown(
    frame: av.VideoFrame, place: tuple[int, int], fill: bool
) -> tuple[dict[str, Any], bytes]:
    turned = frame.rotation % 180 != 0
    width, height = (
        (frame.height, frame.width) if turned else (frame.width, frame.height)
    )
    by_width, by_height = place[0] / width, place[1] / height
    scale = min(1.0, max(by_width, by_height) if fill else min(by_width, by_height))
    # Larger pictures would only take time on their way.
    image = frame.to_image(
        width=max(2, round(frame.width * scale)),
        height=max(2, round(frame.height * scale)),
    )
    if frame.rotation:
        image = image.rotate(frame.rotation, Image.Resampling.BICUBIC, expand=True)
    return {"size": image.size}, image.convert("RGB").tobytes()


def sound(
    file: BinaryIO, *, start: float, seconds: float
) -> Iterator[tuple[dict[str, Any], bytes]]:
    """A part of the sound, as 16-bit stereo. Nothing if there is no sound."""
    with av.open(file) as source:
        if not source.streams.audio:
            return
        stream = source.streams.audio[0]
        origin = (stream.start_time or 0) * stream.time_base
        if start:
            source.seek(
                int((origin + Fraction(start)) / stream.time_base), stream=stream
            )
        resampler = av.AudioResampler(format="s16", layout="stereo", rate=SOUND_RATE)
        left = round(seconds * SOUND_RATE)
        place: int | None = None
        for frame in chain(source.decode(stream), [None]):
            if place is None:
                if frame is None:
                    return
                at = (frame.pts or 0) * frame.time_base - origin - Fraction(start)
                # Where the first piece lies, from the wanted beginning.
                place = round(at * SOUND_RATE)
                if place > 0:
                    silence = min(place, left)
                    left -= silence
                    yield {}, bytes(silence * 4)
            for piece in resampler.resample(frame):
                data = bytes(piece.planes[0])[: piece.samples * 4]
                if place < 0:
                    skipped = min(-place, piece.samples)
                    place += skipped
                    data = data[skipped * 4 :]
                data = data[: left * 4]
                left -= len(data) // 4
                if data:
                    yield {}, data
                if left <= 0:
                    return


def about_sound(file: BinaryIO) -> dict[str, Any]:
    """How long the music is, and its title. Raises ValueError if there is none."""
    with av.open(file) as source:
        if not source.streams.audio:
            raise ValueError("the file has no sound")
        stream = source.streams.audio[0]
        length = (source.duration or 0) / av.time_base
        if not length and stream.duration:
            length = float(stream.duration * stream.time_base)
        next(source.decode(stream))
        names = {**source.metadata, **stream.metadata}
        names = {key.lower(): value for key, value in names.items()}
        return {
            "seconds": length,
            "title": names.get("title"),
            "artist": names.get("artist"),
        }
