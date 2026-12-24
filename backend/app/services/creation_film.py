"""Makes a film of the pages of a draft."""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from fractions import Fraction
from pathlib import Path
from uuid import UUID

from PIL import Image

from .. import schemas
from . import creation_pages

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


def write_film(
    document: schemas.CreationDocument,
    photos: Mapping[UUID, Path],
    folder: Path,
    stem: str,
) -> Iterator[Path]:
    """Writes an MP4 with H.264. Goes on after each page."""
    # Loads all of FFmpeg, which nothing else in this process needs.
    import av

    film = _film(document)
    scale = scale_of(document.size)
    size = (_even(document.size.width * scale), _even(document.size.height * scale))
    path = folder / f"{stem}.mp4"

    def draw(number: int) -> Image.Image:
        page = document.pages[number]
        paper = creation_pages.draw_page(document.size, page, photos, scale)
        return paper if paper.size == size else paper.resize(size)

    # Players can begin before the whole file has arrived.
    with av.open(str(path), "w", options={"movflags": "+faststart"}) as output:
        stream = output.add_stream("libx264", rate=FRAMES_PER_SECOND)
        stream.width, stream.height = size
        stream.pix_fmt = "yuv420p"
        stream.time_base = _TIME_BASE
        stream.options = {"preset": "veryfast", "crf": "19"}
        colors = stream.codec_context
        colors.color_primaries = colors.color_trc = colors.colorspace = _HD_COLORS

        def encode(image: Image.Image, at: int, count: int = 1) -> None:
            frame = av.VideoFrame.from_image(image).reformat(
                format="yuv420p", dst_colorspace="ITU709"
            )
            # Not that of the stream, which the file changes for itself.
            frame.time_base = _TIME_BASE
            for step in range(count):
                frame.pts = at + step
                output.mux(stream.encode(frame))

        end = 0.0
        frame = 0
        before: tuple[Image.Image, int] | None = None
        for number, seconds in enumerate(_seconds(document)):
            page = draw(number)
            first = frame
            end += seconds
            last = round(end * FRAMES_PER_SECOND)
            fade = 0
            if before and film.transition == "fade":
                fade = round(min(_FADE_SECONDS, seconds / 2) * FRAMES_PER_SECOND)
            # The page still moves while the next one appears.
            length = last - first + _fade_frames()
            while frame < last:
                step = frame - first
                if step >= fade and not film.motion:
                    encode(page, frame, last - frame)
                    frame = last
                    break
                image = page
                if film.motion:
                    image = _moved(page, step / length, number % 2 == 0)
                if step < fade and before:
                    old, shown = before
                    if film.motion:
                        share = min(1.0, (shown + step) / (shown + _fade_frames()))
                        old = _moved(old, share, number % 2 == 1)
                    image = Image.blend(old, image, (step + 1) / (fade + 1))
                encode(image, frame)
                frame += 1
            before = (page, last - first)
            if number < len(document.pages) - 1:
                yield path
        output.mux(stream.encode())
    yield path


def _fade_frames() -> int:
    return round(_FADE_SECONDS * FRAMES_PER_SECOND)
