"""Small RAW files, made for tests."""

from __future__ import annotations

import struct
from io import BytesIO

import numpy as np
from PIL import Image

WHITE = 16000
BLACK = 500
#: What the camera multiplies red, green and blue by.
BALANCE = (2.0, 1.0, 1.6)


def jpeg(color: tuple[int, int, int], size: tuple[int, int]) -> bytes:
    buffer = BytesIO()
    Image.new("RGB", size, color).save(buffer, "JPEG", quality=95)
    return buffer.getvalue()


def dng(
    colors: np.ndarray, orientation: int = 1, preview: bytes | None = None
) -> bytes:
    """A DNG whose sensor saw ``colors``: linear RGB from 0 to 1, as height x width x 3.

    The colors are those after the white balance, in linear sRGB.
    """
    height, width = colors.shape[:2]
    mosaic = np.empty((height, width))
    for channel, (y, x) in ((0, (0, 0)), (1, (0, 1)), (1, (1, 0)), (2, (1, 1))):
        values = colors[y::2, x::2, channel] / BALANCE[channel]
        mosaic[y::2, x::2] = BLACK + values * (WHITE - BLACK)
    pixels = mosaic.round().astype("<u2").tobytes()

    # The camera sees linear sRGB, except for the white balance.
    from_xyz = [
        [3.2406, -1.5372, -0.4986],
        [-0.9689, 1.8758, 0.0415],
        [0.0557, -0.2040, 1.0570],
    ]
    matrix = [v / BALANCE[row] for row, line in enumerate(from_xyz) for v in line]

    def rationals(values, kind="<ii"):
        return b"".join(struct.pack(kind, round(v * 10000), 10000) for v in values)

    text = b"Test Camera\0"
    # Tag, type, count and data. Types: byte, text, short, long, (signed) rational.
    tags = [
        (254, 4, 1, struct.pack("<I", 0)),
        (256, 4, 1, struct.pack("<I", width)),
        (257, 4, 1, struct.pack("<I", height)),
        (258, 3, 1, struct.pack("<H", 16)),
        (259, 3, 1, struct.pack("<H", 1)),
        (262, 3, 1, struct.pack("<H", 32803)),
        (271, 2, len(text), text),
        (272, 2, len(text), text),
        (273, 4, 1, None),
        (274, 3, 1, struct.pack("<H", orientation)),
        (277, 3, 1, struct.pack("<H", 1)),
        (278, 4, 1, struct.pack("<I", height)),
        (279, 4, 1, struct.pack("<I", len(pixels))),
        (33421, 3, 2, struct.pack("<HH", 2, 2)),
        (33422, 1, 4, bytes([0, 1, 1, 2])),
        (50706, 1, 4, bytes([1, 4, 0, 0])),
        (50708, 2, len(text), text),
        (50714, 3, 1, struct.pack("<H", BLACK)),
        (50717, 3, 1, struct.pack("<H", WHITE)),
        (50721, 10, 9, rationals(matrix)),
        (50728, 5, 3, rationals([1 / gain for gain in BALANCE], "<II")),
        (50778, 3, 1, struct.pack("<H", 21)),
    ]
    preview_tags = [
        (254, 4, 1, struct.pack("<I", 1)),
        (259, 3, 1, struct.pack("<H", 7)),
        (262, 3, 1, struct.pack("<H", 6)),
        (258, 3, 3, struct.pack("<HHH", 8, 8, 8)),
        (277, 3, 1, struct.pack("<H", 3)),
        (273, 4, 1, None),
    ]
    if preview:
        size = Image.open(BytesIO(preview)).size
        preview_tags += [
            (256, 4, 1, struct.pack("<I", size[0])),
            (257, 4, 1, struct.pack("<I", size[1])),
            (278, 4, 1, struct.pack("<I", size[1])),
            (279, 4, 1, struct.pack("<I", len(preview))),
        ]

    file = bytearray(b"II*\0" + struct.pack("<I", 8))

    def directory(entries, image: bytes, more: bool) -> None:
        start = len(file)
        data_at = start + 2 + 12 * len(entries) + 4
        data = b""
        table = b""
        for tag, kind, count, value in sorted(entries, key=lambda entry: entry[0]):
            if value is None:
                table += struct.pack("<HHI", tag, kind, count) + b"HERE"
                continue
            if len(value) > 4:
                value += b"\0" * (len(value) % 2)
                table += struct.pack("<HHII", tag, kind, count, data_at + len(data))
                data += value
            else:
                table += struct.pack("<HHI", tag, kind, count) + value.ljust(4, b"\0")
        image_at = data_at + len(data)
        end = image_at + len(image) + len(image) % 2
        table = table.replace(b"HERE", struct.pack("<I", image_at))
        file.extend(struct.pack("<H", len(entries)) + table)
        file.extend(struct.pack("<I", end if more else 0) + data + image)
        file.extend(b"\0" * (len(image) % 2))

    directory(tags, pixels, bool(preview))
    if preview:
        directory(preview_tags, preview, False)
    return bytes(file)
