"""Pages for printing: photos in a grid on paper, as a PDF."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageCms, ImageDraw, ImageFont, ImageOps

from .. import models, schemas
from .photo_index import photo_title
from .watermark import caption_font

DPI = 300
# More cannot be seen on paper, and a photo that fills its place is larger than it.
MAX_LONG_EDGE = 12_000
_JPEG_QUALITY = 92
# Shortest and longest side in millimetres.
PAPERS: dict[str, tuple[float, float]] = {
    "A3": (297, 420),
    "A4": (210, 297),
    "A5": (148, 210),
    "letter": (215.9, 279.4),
    "10x15": (100, 150),
    "13x18": (130, 180),
}
# Columns and rows on upright paper.
GRIDS: dict[int, tuple[int, int]] = {
    1: (1, 1),
    2: (1, 2),
    4: (2, 2),
    6: (2, 3),
    9: (3, 3),
    12: (3, 4),
    20: (4, 5),
}
_CAPTION_MM = 6.0
_CAPTION_POINTS = 9
_SMALLEST_MM = 10
_INK = "#1F1E1B"


@dataclass(frozen=True)
class Sheet:
    """A page and the places on it, in pixels."""

    width: int
    height: int
    #: Left, top, width and height of each photo, without its caption.
    places: tuple[tuple[int, int, int, int], ...]
    caption: int


def _px(millimetres: float) -> int:
    return round(millimetres / 25.4 * DPI)


def sheet(layout: schemas.ExportPrint) -> Sheet:
    width, height = PAPERS[layout.paper]
    columns, rows = GRIDS[layout.per_page]
    if layout.landscape:
        width, height, columns, rows = height, width, rows, columns
    caption = _CAPTION_MM if layout.caption != "none" else 0.0
    place_width = (width - 2 * layout.margin - (columns - 1) * layout.gap) / columns
    row_height = (height - 2 * layout.margin - (rows - 1) * layout.gap) / rows
    places = tuple(
        (
            _px(layout.margin + column * (place_width + layout.gap)),
            _px(layout.margin + row * (row_height + layout.gap)),
            _px(place_width),
            _px(row_height - caption),
        )
        for row in range(rows)
        for column in range(columns)
    )
    return Sheet(_px(width), _px(height), places, _px(caption))


def has_room(layout: schemas.ExportPrint) -> bool:
    """Whether margins and gaps leave enough of the paper for the photos."""
    _, _, width, height = sheet(layout).places[0]
    return min(width, height) >= _px(_SMALLEST_MM)


def long_edge(layout: schemas.ExportPrint) -> int:
    """Size in which a photo is rendered for its place."""
    _, _, width, height = sheet(layout).places[0]
    # What fills the place is cut off, so the photo has to be larger.
    return min(MAX_LONG_EDGE, max(width, height) * (2 if layout.fill else 1))


def caption_of(asset: models.Asset, layout: schemas.ExportPrint) -> str:
    if layout.caption == "name":
        return Path(asset.original_filename or "").stem
    if layout.caption == "title":
        return photo_title(asset.metadata_json, asset.texts) or ""
    return ""


def to_srgb(image: Image.Image) -> Image.Image:
    """A page has one colour space, but photos bring their own."""
    profile = image.info.get("icc_profile")
    rgb = image.convert("RGB")
    if not profile:
        return rgb
    try:
        return ImageCms.profileToProfile(
            rgb,
            ImageCms.ImageCmsProfile(BytesIO(profile)),
            ImageCms.createProfile("sRGB"),
            outputMode="RGB",
        )
    except (ImageCms.PyCMSError, OSError):
        return rgb


def _placed(path: Path, size: tuple[int, int], layout: schemas.ExportPrint):
    with Image.open(path) as opened:
        photo = to_srgb(ImageOps.exif_transpose(opened))
    width, height = size
    if layout.turn and (photo.width - photo.height) * (width - height) < 0:
        photo = photo.transpose(Image.Transpose.ROTATE_90)
    resize = ImageOps.fit if layout.fill else ImageOps.contain
    return resize(photo, size, Image.Resampling.LANCZOS)


def _shortened(text: str, font: ImageFont.FreeTypeFont, width: int) -> str:
    if font.getlength(text) <= width:
        return text
    while text and font.getlength(f"{text}…") > width:
        text = text[:-1]
    return f"{text.rstrip()}…"


def write_pdf(
    photos: Sequence[tuple[Path, str]], destination: Path, layout: schemas.ExportPrint
) -> None:
    """`photos` are rendered files and their captions."""
    page = sheet(layout)
    font = caption_font(round(_CAPTION_POINTS / 72 * DPI))
    for start in range(0, len(photos), layout.per_page):
        paper = Image.new("RGB", (page.width, page.height), "white")
        draw = ImageDraw.Draw(paper)
        for (path, caption), (left, top, width, height) in zip(
            photos[start : start + layout.per_page], page.places
        ):
            photo = _placed(path, (width, height), layout)
            x = left + (width - photo.width) // 2
            y = top + (height - photo.height) // 2
            paper.paste(photo, (x, y))
            if caption:
                draw.text(
                    (left + width // 2, y + photo.height + page.caption // 2),
                    _shortened(caption, font, width),
                    fill=_INK,
                    font=font,
                    anchor="mm",
                )
        # Page by page, because one of A3 needs 50 MB.
        paper.save(
            destination,
            "PDF",
            resolution=DPI,
            quality=_JPEG_QUALITY,
            append=start > 0,
        )
