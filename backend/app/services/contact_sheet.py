"""Many small photos in one picture, so that looking at them costs little."""

from __future__ import annotations

import io

from PIL import Image, ImageDraw, ImageFont, ImageOps

CELL = (256, 192)
COLUMNS = 5
_GAP = 4


def contact_sheet(
    photos: list[tuple[int | str, bytes | None]], cell: tuple[int, int] = CELL
) -> bytes:
    """The photos in rows, each with its number. Those without a file stay empty."""
    columns = min(COLUMNS, len(photos))
    rows = -(-len(photos) // columns)
    width, height = cell
    size = (columns * (width + _GAP) - _GAP, rows * (height + _GAP) - _GAP)
    sheet = Image.new("RGB", size, "#202020")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=22)
    for place, (number, data) in enumerate(photos):
        left = place % columns * (width + _GAP)
        top = place // columns * (height + _GAP)
        if data:
            with Image.open(io.BytesIO(data)) as photo:
                small = ImageOps.contain(photo.convert("RGB"), cell)
            offset = (left + (width - small.width) // 2, top)
            sheet.paste(small, offset)
        label = str(number)
        end = draw.textlength(label, font=font)
        draw.rectangle((left, top, left + end + 10, top + 28), fill="black")
        draw.text((left + 5, top + 1), label, font=font, fill="white")
    target = io.BytesIO()
    sheet.save(target, "JPEG", quality=85)
    return target.getvalue()
