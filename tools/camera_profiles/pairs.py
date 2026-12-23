"""Matching colors of a RAW file and of the JPEG that the camera put into it."""

from __future__ import annotations

import io

import numpy as np
import rawpy
from PIL import Image, ImageCms

CELLS = 220


def _cells(image, columns, rows):
    """Mean and relative spread of the cells of a grid."""
    h, w = image.shape[0] // rows, image.shape[1] // columns
    image = image[: h * rows, : w * columns].reshape(rows, h, columns, w, 3)
    return image.mean((1, 3)), image.std((1, 3)).max(-1)


def _resize(image, size):
    bands = [
        Image.fromarray(image[..., i].astype(np.float32)).resize(
            size, Image.Resampling.BOX
        )
        for i in range(3)
    ]
    return np.stack([np.asarray(band) for band in bands], -1)


def linear(path):
    """Linear Rec.2020 with the white balance of the camera, not turned."""
    with rawpy.imread(str(path)) as raw:
        rgb = raw.postprocess(
            half_size=True,
            use_camera_wb=True,
            no_auto_bright=True,
            gamma=(1, 1),
            output_bps=16,
            output_color=rawpy.ColorSpace(8),
            user_flip=0,
        )
        thumb = raw.extract_thumb()
    if thumb.format != rawpy.ThumbFormat.JPEG:
        raise ValueError("no JPEG in it")
    return rgb, thumb.data


ADOBE_TO_SRGB = np.array(
    [[1.398357, -0.398357, 0], [0, 1, 0], [0, -0.042936, 1.042936]], np.float32
)


def picture(data):
    """The JPEG, made smaller while it is read, its size, and if it is Adobe RGB."""
    image = Image.open(io.BytesIO(data))
    size = image.size
    space = image.getexif().get_ifd(0x8769).get(0xA001)
    adobe = space not in (None, 1)
    if image.info.get("icc_profile"):
        name = ImageCms.getProfileDescription(
            ImageCms.ImageCmsProfile(io.BytesIO(image.info["icc_profile"]))
        )
        adobe = "adobe" in name.lower()
        if not adobe and "srgb" not in name.lower():
            raise ValueError(name)
    elif adobe and image.getexif().get_ifd(0xA005).get(1, "R03") != "R03":
        raise ValueError(f"unknown colors: {space}")
    image.draft("RGB", (CELLS * 8, CELLS * 8 * size[1] // size[0]))
    return image.convert("RGB"), size, adobe


def light_of(jpg, size, adobe):
    """Linear sRGB of a picture in a smaller size."""
    from model import decode

    shown = np.asarray(jpg.resize(size, Image.Resampling.BOX), np.float32) / 255
    if adobe:
        return np.clip(shown ** (563 / 256) @ ADOBE_TO_SRGB.T, 0, 1)
    return decode(shown)


def shift(a, b):
    """How far `b` lies beside `a`, in pixels, from the edges in both."""

    def edges(x):
        gy, gx = np.gradient(x)
        g = np.minimum(np.hypot(gx, gy), 0.15)
        window = np.hanning(x.shape[0])[:, None] * np.hanning(x.shape[1])
        return (g - g.mean()) * window

    c = np.fft.ifft2(np.fft.fft2(edges(a)) * np.conj(np.fft.fft2(edges(b)))).real
    y, x = np.unravel_index(c.argmax(), c.shape)
    h, w = c.shape
    return int((y + h // 2) % h - h // 2), int((x + w // 2) % w - w // 2)


def pairs(path):
    """`(linear Rec.2020, encoded sRGB)` of flat parts, and how well both fit."""
    raw, jpeg = linear(path)
    jpg, (jpg_width, jpg_height), adobe = picture(jpeg)
    # The camera may cut a little more, or a chosen format, off the middle.
    ratio, target = raw.shape[1] / raw.shape[0], jpg_width / jpg_height
    spare = raw.shape[1] * 2 - jpg_width
    if 0 < spare < 0.06 * jpg_width:
        # Full size, so the rest is a border that the camera cuts off.
        high = max(raw.shape[0] - jpg_height // 2, 0) // 2
        raw = raw[high : raw.shape[0] - high, spare // 4 : raw.shape[1] - spare // 4]
        ratio = raw.shape[1] / raw.shape[0]
    if ratio > target * 1.002:
        cut = round((raw.shape[1] - raw.shape[0] * target) / 2)
        raw = raw[:, cut : raw.shape[1] - cut]
    elif ratio < target / 1.002:
        cut = round((raw.shape[0] - raw.shape[1] / target) / 2)
        raw = raw[cut : raw.shape[0] - cut]
    if jpg_width < CELLS * 4:
        raise ValueError("small JPEG")
    # Both to the same small size, then moved onto each other.
    from model import encode

    size = (CELLS * 4, round(CELLS * 4 / target))
    light = light_of(jpg, size, adobe)
    clipped = _resize((raw > 64_000).astype(np.uint8) * 255, size) / 255
    raw = _resize(raw, size) / 65535
    gray = encode(raw @ np.array([0.26, 0.68, 0.06], np.float32))
    seen = encode(light.mean(-1))
    dy, dx = shift(gray * seen.mean() / gray.mean(), seen)
    if max(abs(dy), abs(dx)) > size[0] // 25:
        raise ValueError(f"does not fit: {dy} {dx}")
    light = np.roll(light, (dy, dx), (0, 1))
    columns, rows = CELLS, size[1] // 4
    x, _ = _cells(raw, columns, rows)
    y, _ = _cells(light, columns, rows)
    y = encode(y)
    _, sy = _cells(encode(light), columns, rows)
    a, b = np.log(x.mean(-1) + 1e-3)[9:-9, 9:-9].ravel(), y.mean(-1)[9:-9, 9:-9].ravel()
    fit = np.corrcoef(a.argsort().argsort(), b.argsort().argsort())[0, 1]
    if fit < 0.8:
        raise ValueError(f"does not fit: {dy} {dx} {fit:.3f}")
    clipped = _cells(clipped, columns, rows)[0].max(-1) > 0.002
    ok = (sy < 0.04) & ~clipped & (x.min(-1) > 1e-5)
    ok[:9], ok[-9:], ok[:, :9], ok[:, -9:] = False, False, False, False
    return x[ok], y[ok], fit
