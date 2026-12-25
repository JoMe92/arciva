"""Reads videos and music with FFmpeg. Only for the processes of `child.py`."""

from __future__ import annotations

import io
from collections.abc import Iterator
from fractions import Fraction
from itertools import chain
from typing import Any, BinaryIO

import av
from av.container import InputContainer
from av.stream import Disposition, Stream
from PIL import Image

from . import SOUND_RATE

#: Those of the endings that Arciva accepts. FFmpeg looks at the content and reads
#: hundreds of others, in whose rarely used code most errors are found.
_FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,mpegvideo,asf"
_MUSIC_FORMATS = "mp3,mov,mp4,m4a,3gp,3g2,mj2,aac,flac,ogg,wav"
#: Many videos begin with a black or blurred picture.
_SKIPPED_SECONDS = 1
_JPEG_QUALITY = 90
#: Files round their times. Correcting less than this would only be heard as a click.
_GAP_SECONDS = 0.05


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
    with av.open(file, options={"format_whitelist": _FORMATS}) as video:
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
        for frame in chain(_frames(video, stream), [None]):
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


def _frames(file: InputContainer, stream: Stream) -> Iterator[Any]:
    """All that can be read. Players go on after a damaged part as well."""
    for packet in file.demux(stream):
        try:
            frames = packet.decode()
        except av.error.InvalidDataError:
            continue
        yield from frames


def _origin(file: InputContainer) -> Fraction:
    """When the picture begins, as `clip` counts from there, or else the sound."""
    for stream in (*file.streams.video, *file.streams.audio):
        # The cover of music is a picture as well.
        if not stream.disposition & Disposition.attached_pic:
            return (stream.start_time or 0) * stream.time_base
    return Fraction(0)


def sound(
    file: BinaryIO, *, start: float, seconds: float
) -> Iterator[tuple[dict[str, Any], bytes]]:
    """A part of the sound, as 16-bit stereo. Nothing if there is no sound.

    It fits the pictures of `clip`: where the file has no sound for a while, or not yet,
    it is silent.
    """
    formats = f"{_FORMATS},{_MUSIC_FORMATS}"
    with av.open(file, options={"format_whitelist": formats}) as source:
        if not source.streams.audio:
            return
        stream = source.streams.audio[0]
        begin = _origin(source) + Fraction(start)
        if start:
            source.seek(int(begin / stream.time_base), stream=stream)
        resampler = av.AudioResampler(format="s16", layout="stereo", rate=SOUND_RATE)
        left = round(seconds * SOUND_RATE)
        # Where the next sample belongs, counted from the wanted beginning.
        place: int | None = None
        for frame in chain(_frames(source, stream), [None]):
            for piece in resampler.resample(frame):
                at = place or 0
                if piece.pts is not None:
                    at = round((piece.pts * piece.time_base - begin) * SOUND_RATE)
                if place is None or at - place > _GAP_SECONDS * SOUND_RATE:
                    silence = min(left, max(0, at - max(0, place or 0)))
                    left -= silence
                    yield from _silence(silence)
                    place = at
                skipped = min(max(-place, 0), piece.samples)
                place += piece.samples
                data = bytes(piece.planes[0])[skipped * 4 : piece.samples * 4]
                data = data[: left * 4]
                left -= len(data) // 4
                if data:
                    yield {}, data
                if left <= 0:
                    return


def _silence(samples: int) -> Iterator[tuple[dict[str, Any], bytes]]:
    for begin in range(0, samples, SOUND_RATE):
        yield {}, bytes(min(SOUND_RATE, samples - begin) * 4)


def about_sound(file: BinaryIO) -> dict[str, Any]:
    """How long the music is, and its title. Raises ValueError if there is none."""
    with av.open(file, options={"format_whitelist": _MUSIC_FORMATS}) as source:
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
