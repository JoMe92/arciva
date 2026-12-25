"""Mixes the sound of a film: music, and the videos on its pages."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import numpy as np

from ..decoding import SOUND_RATE, pool

_CHANNELS = 2
_SAMPLE_BYTES = 2 * _CHANNELS
#: What is left of the music while a video can be heard.
_BEHIND_A_VIDEO = 0.2
#: Within this time the music becomes quieter or louder.
_CHANGE_SECONDS = 0.5
_END_SECONDS = 2.0
#: Cutting a sound in the middle would click.
_EDGE_SECONDS = 0.02


def read(path: Path, start: float, seconds: float) -> Iterator[bytes]:
    request = {"operation": "sound", "start": start, "seconds": seconds}
    for _, data in pool.stream("sounds", path, request):
        yield data


def of_a_video(path: Path, start: float, seconds: float, volume: float) -> np.ndarray:
    """Samples in rows of two. Empty if the video has no sound."""
    if volume <= 0:
        return np.zeros((0, _CHANNELS), np.float32)
    samples = np.frombuffer(b"".join(read(path, start, seconds)), "<i2")
    sound = samples.reshape(-1, _CHANNELS).astype(np.float32) * volume
    edge = min(len(sound) // 2, round(_EDGE_SECONDS * SOUND_RATE))
    if edge:
        rise = np.linspace(0, 1, edge, dtype=np.float32)[:, None]
        sound[:edge] *= rise
        sound[-edge:] *= rise[::-1]
    return sound


class Music:
    """Goes on from page to page, and begins again if the film is longer.

    It lies on the disk meanwhile: a quarter of an hour needs 170 MB.
    """

    def __init__(
        self, path: Path, folder: Path, *, start: float, seconds: float, volume: float
    ) -> None:
        self._volume = volume
        self._length = round(seconds * SOUND_RATE)
        self._at = 0
        self._loudness = 1.0
        self._path = folder / "music.pcm"
        with self._path.open("wb") as file:
            for data in read(path, start, seconds):
                file.write(data)
        self._size = self._path.stat().st_size // _SAMPLE_BYTES
        self._file = self._path.open("rb")

    def close(self) -> None:
        self._file.close()
        self._path.unlink(missing_ok=True)

    def _read(self, count: int) -> np.ndarray:
        parts: list[bytes] = []
        while self._size and count:
            place = self._at % self._size
            part = min(count, self._size - place)
            self._file.seek(place * _SAMPLE_BYTES)
            parts.append(self._file.read(part * _SAMPLE_BYTES))
            self._at += part
            count -= part
        samples = np.frombuffer(b"".join(parts), "<i2").reshape(-1, _CHANNELS)
        return samples.astype(np.float32)

    def next(self, count: int, *, behind: bool) -> np.ndarray:
        """The next samples, quieter if a video can be heard with them."""
        begun = self._at
        sound = self._read(count)
        if not len(sound):
            return np.zeros((count, _CHANNELS), np.float32)
        wanted = _BEHIND_A_VIDEO if behind else 1.0
        step = np.arange(1, count + 1, dtype=np.float32) / (
            _CHANGE_SECONDS * SOUND_RATE
        )
        if wanted < self._loudness:
            loudness = np.maximum(self._loudness - step, wanted)
        else:
            loudness = np.minimum(self._loudness + step, wanted)
        self._loudness = float(loudness[-1])
        left = self._length - begun - np.arange(count, dtype=np.float32)
        end = np.clip(left / (_END_SECONDS * SOUND_RATE), 0, 1)
        return sound * (loudness * end * self._volume)[:, None]


def mixed(
    count: int, video: np.ndarray, music: Music | None, *, behind: bool
) -> np.ndarray:
    """`count` samples as 16-bit numbers."""
    sound = (
        music.next(count, behind=behind)
        if music
        else np.zeros((count, _CHANNELS), np.float32)
    )
    sound[: len(video)] += video
    return np.clip(np.rint(sound), -32768, 32767).astype("<i2")
