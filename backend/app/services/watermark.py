"""Text that is drawn on exported photos."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from .. import schemas

# The font of Pillow has no umlauts and accents.
FONT_FILE = Path(__file__).parent.parent / "fonts" / "DejaVuSans.ttf"
# Larger than most photos need it: getting smaller costs no sharpness.
_SIZE = 160


@lru_cache(maxsize=1)
def _font() -> ImageFont.FreeTypeFont:
    # Other ways to place the letters are not on every system.
    return ImageFont.truetype(FONT_FILE, _SIZE, layout_engine=ImageFont.Layout.BASIC)


def caption_font(size: int) -> ImageFont.FreeTypeFont:
    return _font().font_variant(size=size)


def missing_letters(text: str) -> str:
    """The letters that the font does not have, each once."""
    box = bytes(_font().getmask("\uffff"))
    unknown = (
        letter
        for letter in dict.fromkeys(text)
        if letter != " " and bytes(_font().getmask(letter)) == box
    )
    return "".join(unknown)


def draw(mark: schemas.ExportWatermark) -> dict[str, Any]:
    """The text as a drawing for `arciva_imaging.export_photo`."""
    # Threads must not share a font while they draw.
    font = _font().font_variant()
    left, top, right, bottom = (round(side) for side in font.getbbox(mark.text))
    drawing = Image.new("L", (max(1, right - left), max(1, bottom - top)))
    ImageDraw.Draw(drawing).text((-left, -top), mark.text, fill=255, font=font)
    return {
        "mask": drawing.tobytes(),
        "width": drawing.width,
        "height": drawing.height,
        "place": mark.place,
        "size": mark.size,
        "opacity": mark.opacity,
        "color": (255, 255, 255) if mark.tone == "light" else (0, 0, 0),
    }
