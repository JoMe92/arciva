"""Draws the pages of a draft in full size, from photos that are already rendered."""

from __future__ import annotations

from collections.abc import Iterator, Mapping, Sequence
from pathlib import Path
from uuid import UUID

from PIL import Image, ImageDraw, ImageOps

from .. import schemas
from .print_pages import DPI, MAX_LONG_EDGE, to_srgb
from .watermark import caption_font

# Of a page in pixels. A2 with 300 dpi, which needs 100 MB.
MAX_PAGE_EDGE = 7100
#: Distance between lines, as in the editor.
LINE_HEIGHT = 1.25
_JPEG_QUALITY = 92


def scale_of(size: schemas.CreationSize) -> float:
    """Pixels for each unit of the page."""
    scale = DPI / 25.4 if size.unit == "mm" else 1.0
    return min(scale, MAX_PAGE_EDGE / max(size.width, size.height))


def with_bleed(
    document: schemas.CreationDocument, bleed: float
) -> schemas.CreationDocument:
    """Larger pages, of which the printer cuts `bleed` off on each side.

    Photos at an edge of the page go on into them, so that no white line is left if
    the cut is not exact.
    """
    size = document.size
    near = 0.2  # Millimetres

    def moved(
        item: schemas.CreationPhoto | schemas.CreationText,
    ) -> schemas.CreationPhoto | schemas.CreationText:
        left, top = item.x, item.y
        right, bottom = left + item.width, top + item.height
        if isinstance(item, schemas.CreationPhoto) and item.fill:
            if left < near:
                left = min(left, -bleed)
            if top < near:
                top = min(top, -bleed)
            if right > size.width - near:
                right = max(right, size.width + bleed)
            if bottom > size.height - near:
                bottom = max(bottom, size.height + bleed)
        place = {
            "x": left + bleed,
            "y": top + bleed,
            "width": right - left,
            "height": bottom - top,
        }
        return item.model_copy(update=place)

    return document.model_copy(
        update={
            "size": size.model_copy(
                update={
                    "width": size.width + 2 * bleed,
                    "height": size.height + 2 * bleed,
                }
            ),
            "pages": [
                page.model_copy(update={"items": [moved(item) for item in page.items]})
                for page in document.pages
            ],
        }
    )


def long_edges(
    document: schemas.CreationDocument, scale: float | None = None
) -> dict[UUID, int]:
    """In which size each photo is needed, for its largest place."""
    scale = scale or scale_of(document.size)
    edges: dict[UUID, int] = {}
    for page in document.pages:
        for item in page.items:
            if not isinstance(item, schemas.CreationPhoto):
                continue
            edge = max(item.width, item.height) * scale
            if item.fill:
                # What fills the place is cut off, so the photo has to be larger.
                edge *= 2 * item.zoom
            edges[item.asset_id] = max(
                edges.get(item.asset_id, 32), min(MAX_LONG_EDGE, round(edge))
            )
    return edges


Box = tuple[float, float, float, float]


def _shown_part(photo: Image.Image, item: schemas.CreationPhoto, place: Box) -> Box:
    """The part of a photo that is in its place."""
    left, top, right, bottom = place
    ratio = (right - left) / (bottom - top)
    width = min(photo.width, photo.height * ratio) / item.zoom
    height = width / ratio
    # One side is often exactly as long as the photo, but rounding can make it longer by
    # a trillionth. Pillow refuses to draw even that.
    x = max(0.0, photo.width - width) * item.focus_x
    y = max(0.0, photo.height - height) * item.focus_y
    return x, y, min(photo.width, x + width), min(photo.height, y + height)


def draw_photo(
    paper: Image.Image, photo: Image.Image, item: schemas.CreationPhoto, scale: float
) -> None:
    left, top = item.x * scale, item.y * scale
    right, bottom = left + item.width * scale, top + item.height * scale
    if item.fill:
        part: Box = _shown_part(photo, item, (left, top, right, bottom))
    else:
        part = (0, 0, photo.width, photo.height)
        fit = min((right - left) / photo.width, (bottom - top) / photo.height)
        left += (right - left - photo.width * fit) / 2
        top += (bottom - top - photo.height * fit) / 2
        right, bottom = left + photo.width * fit, top + photo.height * fit

    # Only what is on the page: a place can be much larger.
    x0, y0 = max(0, round(left)), max(0, round(top))
    x1, y1 = min(paper.width, round(right)), min(paper.height, round(bottom))
    if x1 <= x0 or y1 <= y0:
        return
    by_x = (part[2] - part[0]) / (right - left)
    by_y = (part[3] - part[1]) / (bottom - top)
    box = (
        max(part[0], part[0] + (x0 - left) * by_x),
        max(part[1], part[1] + (y0 - top) * by_y),
        min(part[2], part[0] + (x1 - left) * by_x),
        min(part[3], part[1] + (y1 - top) * by_y),
    )
    piece = photo.resize((x1 - x0, y1 - y0), Image.Resampling.LANCZOS, box=box)
    paper.paste(piece, (x0, y0))


def _draw_text(paper: Image.Image, item: schemas.CreationText, scale: float) -> None:
    size = max(1, round(item.size * scale))
    font = caption_font(size)
    ascent, descent = font.getmetrics()
    line = LINE_HEIGHT * item.size * scale
    # Browsers put the letters in the middle of their line.
    baseline = item.y * scale + (line - ascent - descent) / 2 + ascent
    anchor, share = {"left": ("ls", 0), "center": ("ms", 0.5), "right": ("rs", 1)}[
        item.align
    ]
    x = (item.x + item.width * share) * scale
    draw = ImageDraw.Draw(paper)
    for number, text in enumerate(item.text.split("\n")):
        draw.text(
            (x, baseline + number * line),
            text,
            fill=item.color,
            font=font,
            anchor=anchor,
        )


def draw_page(
    size: schemas.CreationSize,
    page: schemas.CreationPage,
    photos: Mapping[UUID, Path],
    scale: float | None = None,
) -> Image.Image:
    scale = scale or scale_of(size)
    paper = new_paper(size, page.background, scale)
    draw_items(paper, page.items, photos, scale)
    return paper


def new_paper(size: schemas.CreationSize, color: str, scale: float) -> Image.Image:
    return Image.new(
        "RGB", (round(size.width * scale), round(size.height * scale)), color
    )


def draw_items(
    paper: Image.Image,
    items: Sequence[schemas.CreationPhoto | schemas.CreationText],
    photos: Mapping[UUID, Path],
    scale: float,
) -> None:
    for item in items:
        if isinstance(item, schemas.CreationText):
            _draw_text(paper, item, scale)
            continue
        with Image.open(photos[item.asset_id]) as opened:
            photo = to_srgb(ImageOps.exif_transpose(opened))
        draw_photo(paper, photo, item, scale)


def write_files(
    job: schemas.CreationExport, photos: Mapping[UUID, Path], folder: Path, stem: str
) -> Iterator[Path]:
    """Writes one PDF, or an image for each page. Goes on after each page."""
    document = job.document
    pdf = job.format == "PDF"
    dpi = scale_of(document.size) * 25.4 if document.size.unit == "mm" else DPI
    digits = len(str(len(document.pages)))
    ending = {"JPEG": "jpg", "PNG": "png", "PDF": "pdf"}[job.format]
    for number, page in enumerate(document.pages):
        name = stem
        if not pdf and len(document.pages) > 1:
            name = f"{stem}-{number + 1:0{digits}}"
        path = folder / f"{name}.{ending}"
        paper = draw_page(document.size, page, photos)
        if pdf:
            paper.save(
                path, "PDF", resolution=dpi, quality=_JPEG_QUALITY, append=number > 0
            )
        elif job.format == "PNG":
            paper.save(path, "PNG", dpi=(dpi, dpi))
        else:
            paper.save(
                path, "JPEG", quality=_JPEG_QUALITY, subsampling=0, dpi=(dpi, dpi)
            )
        yield path
