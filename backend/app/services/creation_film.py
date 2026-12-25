"""Makes a film of the pages of a draft."""

from __future__ import annotations

from collections.abc import Container, Iterator, Mapping
from fractions import Fraction
from pathlib import Path
from typing import NamedTuple
from uuid import UUID

import numpy as np
from PIL import Image, ImageChops

from .. import schemas
from ..decoding import SOUND_RATE, pool
from . import creation_pages, film_sound

FRAMES_PER_SECOND = 30
#: Phones and social networks show no more than Full HD.
LONG_EDGE = 1920
MAX_MINUTES = 15
_TIME_BASE = Fraction(1, FRAMES_PER_SECOND)
_FADE_SECONDS = 0.8
#: How much larger a page becomes while it is shown.
_MOTION = 0.08
#: BT.709, as players expect it for this size.
_HD_COLORS = 1
_SOUND_BITS = 192_000


class Written(NamedTuple):
    path: Path
    #: How many are finished.
    pages: int
    #: Of the whole film, from 0 to 1.
    share: float


def scale_of(size: schemas.CreationSize) -> float:
    return min(creation_pages.scale_of(size), LONG_EDGE / max(size.width, size.height))


def _film(document: schemas.CreationDocument) -> schemas.CreationFilm:
    return document.film or schemas.CreationFilm()


def _seconds(document: schemas.CreationDocument) -> list[float]:
    usual = _film(document).seconds
    return [page.seconds or usual for page in document.pages]


def seconds_of(document: schemas.CreationDocument) -> float:
    return sum(_seconds(document))


def _even(length: float) -> int:
    # The colours of a film have half the resolution.
    return max(2, round(length / 2) * 2)


def _moved(page: Image.Image, share: float, closer: bool) -> Image.Image:
    """The page at a moment of its slow movement, from 0 to 1."""
    zoom = 1 + _MOTION * (share if closer else 1 - share)
    width, height = page.width / zoom, page.height / zoom
    left, top = (page.width - width) / 2, (page.height - height) / 2
    # Parts of a pixel count, otherwise the picture trembles.
    box = (left, top, left + width, top + height)
    return page.resize(page.size, Image.Resampling.BICUBIC, box=box)


def video_on(
    page: schemas.CreationPage, clips: Container[UUID]
) -> schemas.CreationPhoto | None:
    for item in page.items:
        if isinstance(item, schemas.CreationPhoto) and item.asset_id in clips:
            return item
    return None


def _playing(
    document: schemas.CreationDocument,
    page: schemas.CreationPage,
    item: schemas.CreationPhoto,
    path: Path,
    photos: Mapping[UUID, Path],
    scale: float,
    seconds: float,
) -> Iterator[Image.Image]:
    """The page with each picture of its video. It ends where the video ends."""
    size, number = document.size, page.items.index(item)
    under = creation_pages.new_paper(size, page.background, scale)
    creation_pages.draw_items(under, page.items[:number], photos, scale)
    # What lies on the video is drawn once, on black and on white. The difference
    # shows how much of the video is seen through it.
    over: tuple[Image.Image, Image.Image] | None = None
    if above := page.items[number + 1 :]:
        dark, light = (
            creation_pages.new_paper(size, color, scale) for color in ("black", "white")
        )
        creation_pages.draw_items(dark, above, photos, scale)
        creation_pages.draw_items(light, above, photos, scale)
        over = dark, ImageChops.subtract(light, dark)
    request = {
        "operation": "clip",
        "start": item.start,
        "seconds": seconds,
        "rate": FRAMES_PER_SECOND,
        "place": [
            max(1, round(item.width * scale * item.zoom)),
            max(1, round(item.height * scale * item.zoom)),
        ],
        "fill": item.fill,
    }
    image = under
    for info, data in pool.stream("clips", path, request):
        if data:
            width, height = info["size"]
            picture = Image.frombytes("RGB", (int(width), int(height)), data)
            image = under.copy()
            creation_pages.draw_photo(image, picture, item, scale)
            if over:
                image = ImageChops.add(ImageChops.multiply(image, over[1]), over[0])
        yield image


class _Page:
    """What is shown of a page at each moment."""

    def __init__(
        self,
        image: Image.Image | None,
        pictures: Iterator[Image.Image] | None,
        size: tuple[int, int],
        moving: bool,
        closer: bool,
    ) -> None:
        self._pictures, self._size = pictures, size
        self._image = self._fitting(image) if image else None
        self.moving, self._closer = moving, closer
        #: The same picture from the beginning to the end.
        self.still = pictures is None and not moving

    def _fitting(self, image: Image.Image) -> Image.Image:
        return image if image.size == self._size else image.resize(self._size)

    def next(self) -> None:
        """Goes on in the video. After its end, the last picture stays."""
        if self._pictures and (picture := next(self._pictures, None)):
            self._image = self._fitting(picture)

    def at(self, share: float) -> Image.Image:
        if self._image is None:
            raise pool.DecodingError("the video has no picture at this place")
        if not self.moving:
            return self._image
        return _moved(self._image, min(1.0, share), self._closer)


def write_film(
    document: schemas.CreationDocument,
    photos: Mapping[UUID, Path],
    folder: Path,
    stem: str,
    clips: Mapping[UUID, Path] | None = None,
    music: Path | None = None,
) -> Iterator[Written]:
    """Writes an MP4 with H.264. Goes on after each page and each second of moving
    pictures, so that somebody can stop it.

    `clips` are the videos among the photos.
    """
    # Loads all of FFmpeg, which nothing else in this process needs.
    import av

    clips = clips or {}
    film = _film(document)
    scale = scale_of(document.size)
    size = (_even(document.size.width * scale), _even(document.size.height * scale))
    path = folder / f"{stem}.mp4"
    all_seconds = _seconds(document)
    videos = [video_on(page, clips) for page in document.pages]
    song: film_sound.Music | None = None
    if music and film.music and film.music.volume > 0:
        song = film_sound.Music(
            music,
            folder,
            start=film.music.start,
            seconds=sum(all_seconds),
            volume=film.music.volume,
        )
    audible = song is not None or any(item and item.volume > 0 for item in videos)

    # Players can begin before the whole file has arrived.
    # The sound of a page is written before its pictures, which can be a minute.
    options = {"movflags": "+faststart", "max_interleave_delta": "0"}
    try:
        with av.open(str(path), "w", options=options) as output:
            stream = output.add_stream("libx264", rate=FRAMES_PER_SECOND)
            stream.width, stream.height = size
            stream.pix_fmt = "yuv420p"
            stream.time_base = _TIME_BASE
            stream.options = {"preset": "veryfast", "crf": "19"}
            colors = stream.codec_context
            colors.color_primaries = colors.color_trc = colors.colorspace = _HD_COLORS
            voice = None
            if audible:
                voice = output.add_stream("aac", rate=SOUND_RATE, layout="stereo")
                voice.bit_rate = _SOUND_BITS

            def encode(image: Image.Image, at: int, count: int = 1) -> None:
                frame = av.VideoFrame.from_image(image).reformat(
                    format="yuv420p", dst_colorspace="ITU709"
                )
                # Not that of the stream, which the file changes for itself.
                frame.time_base = _TIME_BASE
                for step in range(count):
                    frame.pts = at + step
                    output.mux(stream.encode(frame))

            def play(video: np.ndarray, first: int, last: int) -> None:
                """The sound of a page, in pieces of a second."""
                samples = SOUND_RATE // FRAMES_PER_SECOND
                for begin in range(first, last, FRAMES_PER_SECOND):
                    count = min(FRAMES_PER_SECOND, last - begin) * samples
                    skipped = (begin - first) * samples
                    heard = film_sound.mixed(
                        count,
                        video[skipped : skipped + count],
                        song,
                        behind=len(video) > 0,
                    )
                    piece = av.AudioFrame.from_ndarray(
                        heard.reshape(1, -1), format="s16", layout="stereo"
                    )
                    piece.sample_rate = SOUND_RATE
                    piece.time_base = Fraction(1, SOUND_RATE)
                    piece.pts = begin * samples
                    output.mux(voice.encode(piece))

            end = 0.0
            frame = 0
            all_frames = round(sum(all_seconds) * FRAMES_PER_SECOND)
            before: tuple[_Page, int] | None = None
            for number, (page, seconds) in enumerate(zip(document.pages, all_seconds)):
                first = frame
                end += seconds
                last = round(end * FRAMES_PER_SECOND)
                item = videos[number]
                sound = np.zeros((0, 2), np.float32)
                if item:
                    clip = clips[item.asset_id]
                    if audible:
                        sound = film_sound.of_a_video(
                            clip, item.start, seconds, item.volume
                        )
                    pictures = _playing(
                        document, page, item, clip, photos, scale, seconds
                    )
                    # A video moves by itself.
                    now = _Page(None, pictures, size, False, True)
                else:
                    image = creation_pages.draw_page(document.size, page, photos, scale)
                    now = _Page(image, None, size, film.motion, number % 2 == 0)
                if voice:
                    play(sound, first, last)
                fade = 0
                if before and film.transition == "fade":
                    fade = round(min(_FADE_SECONDS, seconds / 2) * FRAMES_PER_SECOND)
                # The page still moves while the next one appears.
                length = last - first + _fade_frames()
                while frame < last:
                    step = frame - first
                    now.next()
                    image = now.at(step / length)
                    if step >= fade and now.still:
                        encode(image, frame, last - frame)
                        frame = last
                        break
                    if step < fade and before:
                        old, shown = before
                        share = (shown + step) / (shown + _fade_frames())
                        image = Image.blend(
                            old.at(share), image, (step + 1) / (fade + 1)
                        )
                    encode(image, frame)
                    frame += 1
                    if frame < last and (frame - first) % FRAMES_PER_SECOND == 0:
                        yield Written(path, number, frame / all_frames)
                if item:
                    pictures.close()
                before = (now, last - first)
                if number < len(document.pages) - 1:
                    yield Written(path, number + 1, frame / all_frames)
            output.mux(stream.encode())
            if voice:
                output.mux(voice.encode())
    finally:
        if song:
            song.close()
    yield Written(path, len(document.pages), 1.0)


def _fade_frames() -> int:
    return round(_FADE_SECONDS * FRAMES_PER_SECOND)
