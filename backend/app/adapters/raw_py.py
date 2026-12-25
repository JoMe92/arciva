"""
Adapters for interacting with the ``rawpy`` library.

This module isolates direct ``rawpy`` usage behind a thin layer so higher
level services can remain testable without importing the heavy dependency.
The adapter exposes lightweight data classes describing RAW file
characteristics and embedded thumbnails.
"""

from __future__ import annotations

from contextlib import AbstractContextManager, contextmanager
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
import threading
from typing import Any, BinaryIO, Iterator, NamedTuple, Optional, Union

import arciva_imaging
import numpy as np
from PIL import Image, ImageOps

from . import raw_colors

try:  # pragma: no cover - import guarded for environments without rawpy
    import rawpy
except ImportError:  # pragma: no cover - handled gracefully by the service layer
    rawpy = None  # type: ignore[assignment]


#: Only `Path` works outside of the processes that read photos, see `decoding`.
Source = Union[Path, BinaryIO]


class RawPyAdapterError(RuntimeError):
    """
    Raised when the ``rawpy`` adapter fails to process a RAW file.
    """


@dataclass(slots=True)
class RawPyThumbnail:
    """
    Details about an embedded RAW thumbnail.

    Parameters
    ----------
    format : str
        Thumbnail format identifier as exposed by ``rawpy`` (e.g., ``jpeg`` or
        ``bitmap``).
    data : bytes
        Raw thumbnail payload.
    width : Optional[int]
        Width reported by ``rawpy`` for the thumbnail.
    height : Optional[int]
        Height reported by ``rawpy`` for the thumbnail.
    """

    format: str
    data: bytes
    width: Optional[int]
    height: Optional[int]


@dataclass(slots=True)
class RawPyReadResult:
    """
    Result produced by the ``RawPyAdapter`` after parsing a RAW file.

    Parameters
    ----------
    width : Optional[int]
        Orientation-corrected width returned by ``rawpy``.
    height : Optional[int]
        Orientation-corrected height returned by ``rawpy``.
    raw_width : Optional[int]
        Sensor width reported for the RAW mosaic.
    raw_height : Optional[int]
        Sensor height reported for the RAW mosaic.
    flip : Optional[int]
        Value describing how the image should be flipped/rotated as per LibRaw.
    color_description : Optional[str]
        CFA channel order description (e.g., ``RGBG``).
    thumbnail : Optional[RawPyThumbnail]
        Embedded thumbnail details when available.
    photo_size : Optional[tuple[int, int]]
        Width and height that the photo will have once it is developed.
    """

    width: Optional[int]
    height: Optional[int]
    raw_width: Optional[int]
    raw_height: Optional[int]
    flip: Optional[int]
    color_description: Optional[str]
    thumbnail: Optional[RawPyThumbnail]
    photo_size: Optional[tuple[int, int]] = None


# One RAW photo at a time. They use all cores and a lot of memory.
developing: AbstractContextManager = threading.Lock()
#: Larger ones are refused. See `max_megapixels` in the settings.
most_pixels = 210_000_000

_XYZ_FROM_SRGB = np.array(
    [
        [0.412453, 0.357580, 0.180423],
        [0.212671, 0.715160, 0.072169],
        [0.019334, 0.119193, 0.950227],
    ]
)
_REC2020_FROM_SRGB = np.array(
    [
        [0.6274, 0.3293, 0.0433],
        [0.0691, 0.9195, 0.0114],
        [0.0164, 0.0880, 0.8956],
    ]
)


def _knows_colors(raw: Any, camera: raw_colors.Camera) -> bool:
    """Whether the colors of this camera were measured, by us or by LibRaw."""
    return bool(
        np.any(raw.color_matrix)
        or raw_colors.measured(camera)
        or np.any(raw.rgb_xyz_matrix)
    )


def _balance(raw: Any) -> list[float]:
    balance = raw.camera_whitebalance[:3]
    if not all(value > 0 for value in balance):
        balance = raw.daylight_whitebalance[:3]
    return [float(value) for value in balance]


def _from_xyz(raw: Any, camera: raw_colors.Camera) -> Optional[np.ndarray]:
    """From XYZ to the colors of the camera, if somebody measured it."""
    # LibRaw takes new cameras for older ones whose name begins alike.
    from_xyz = np.array(raw_colors.measured(camera) or raw.rgb_xyz_matrix, dtype=float)[
        :3
    ]
    to_srgb = np.array(raw.color_matrix, dtype=float)[:3, :3]
    if not from_xyz.any() and abs(np.linalg.det(to_srgb)) > 1e-6:
        # DNG files bring another one, for colors balanced for daylight.
        daylight = np.array(raw.daylight_whitebalance[:3], dtype=float)
        balanced = np.linalg.inv(to_srgb) @ np.linalg.inv(_XYZ_FROM_SRGB)
        from_xyz = balanced / daylight[:, None]
    if not from_xyz.any() or not np.isfinite(from_xyz).all():
        return None
    return from_xyz


def _light(raw: Any, camera: raw_colors.Camera) -> Optional[raw_colors.Light]:
    """None for cameras whose colors nobody knows."""
    balance = _balance(raw)
    if raw.num_colors != 3 or min(balance) <= 0:
        return None
    from_xyz = _from_xyz(raw, camera)
    if from_xyz is not None and abs(np.linalg.det(from_xyz)) < 1e-9:
        from_xyz = None
    return raw_colors.Light(
        balance,
        _color_matrix(raw, camera).tolist(),
        None if from_xyz is None else from_xyz.tolist(),
    )


def _color_matrix(raw: Any, camera: raw_colors.Camera) -> np.ndarray:
    """From white balanced colors of the camera to linear Rec. 2020."""
    # DNG files bring their own.
    to_srgb = np.array(raw.color_matrix)[:3, :3]
    if not to_srgb.any():
        # LibRaw takes new cameras for older ones whose name begins alike.
        from_xyz = np.array(
            raw_colors.measured(camera) or raw.rgb_xyz_matrix, dtype=float
        )[:3]
        if not from_xyz.any():
            from_xyz = np.array(raw_colors.similar(camera), dtype=float)
        from_srgb = from_xyz @ _XYZ_FROM_SRGB
        # White stays white.
        from_srgb /= from_srgb.sum(axis=1, keepdims=True)
        to_srgb = np.linalg.inv(from_srgb)
    return _REC2020_FROM_SRGB @ to_srgb


def _photo_area(sizes: Any) -> tuple[int, int, int, int]:
    """Left, top, width and height of what the camera shows of its sensor."""
    left, top = sizes.left_margin, sizes.top_margin
    width, height = sizes.width, sizes.height
    crop_left, crop_top = sizes.crop_left_margin, sizes.crop_top_margin
    crop_width, crop_height = sizes.crop_width, sizes.crop_height
    if (
        min(crop_width, crop_height) >= 16
        and left <= crop_left
        and top <= crop_top
        and crop_left + crop_width <= left + width
        and crop_top + crop_height <= top + height
    ):
        return crop_left, crop_top, crop_width, crop_height
    return left, top, width, height


def _black_is_unknown(raw: Any) -> bool:
    """Phase One measures black for each row, and only LibRaw itself can read that."""
    if any(raw.black_level_per_channel):
        return False
    return int(raw.raw_image.min()) > raw.white_level / 100


def _levels(raw: Any) -> tuple[list[float], float]:
    """What the sensor gives for black, by color, and for white."""
    black = raw.black_level_per_channel
    levels = [black[0], (black[1] + black[3]) / 2, black[2]]
    # Some sensors reach their limit before the numbers do.
    white = min([raw.white_level, *(raw.camera_white_level_per_channel or [])])
    if white >= raw.white_level / 8:
        return levels, white
    # LibRaw read both from the wrong place, as Canon moves them in new cameras. But the
    # edge of the sensor is covered, so it is black.
    sizes = raw.sizes
    if sizes.left_margin >= 32:
        rows = slice(sizes.top_margin, sizes.top_margin + sizes.height)
        edge = raw.raw_image[rows, 8 : sizes.left_margin - 8]
        levels = [float(np.median(edge))] * 3
    return levels, raw.white_level


#: Quarter turns to the left for the numbers that LibRaw gives.
_TURNS = {3: 2, 5: 1, 6: 3}


@contextmanager
def _opened(source: Source) -> Iterator[Any]:
    """The RAW file, if it is no larger than allowed. No pixels are read yet."""
    with rawpy.imread(str(source) if isinstance(source, Path) else source) as raw:
        if raw.sizes.raw_width * raw.sizes.raw_height > most_pixels:
            megapixels = most_pixels // 10**6
            raise ValueError(f"the photo has more than {megapixels} megapixels")
        yield raw


def _developed_by_libraw(raw: Any) -> np.ndarray:
    """All colors at each pixel, or a rare sensor."""
    # Afterwards LibRaw has forgotten how the camera was held.
    sizes = raw.sizes
    pixels = raw.postprocess(
        output_bps=16,
        gamma=(1, 1),
        no_auto_bright=True,
        use_camera_wb=True,
        output_color=rawpy.ColorSpace.Rec2020,
        user_flip=0,
    )
    # Not if LibRaw turned or stretched the pixels of the sensor.
    if pixels.shape[:2] == (sizes.height, sizes.width):
        left, top, width, height = _photo_area(sizes)
        left, top = left - sizes.left_margin, top - sizes.top_margin
        pixels = pixels[top : top + height, left : left + width]
    turns = _TURNS.get(sizes.flip, 0)
    return np.ascontiguousarray(np.rot90(pixels, turns))


def linear_photo(
    raw: Any, camera: raw_colors.Camera = raw_colors.UNKNOWN
) -> arciva_imaging.LinearPhoto:
    """The colors the sensor saw, with the white balance of the camera.

    Linear Rec. 2020 with 16 bits, before any curve. See ``raw::Linear`` in native/.
    """
    pattern = raw.raw_pattern if raw.raw_type == rawpy.RawType.Flat else None
    if (
        pattern is None
        or pattern.shape not in ((2, 2), (6, 6))
        or raw.num_colors != 3
        or raw.color_desc != b"RGBG"
        or raw.sizes.pixel_aspect != 1
        or _black_is_unknown(raw)
    ):
        pixels = _developed_by_libraw(raw)
        return arciva_imaging.LinearPhoto.from_pixels(
            pixels, pixels.shape[1], pixels.shape[0]
        )

    left, top, width, height = area = _photo_area(raw.sizes)
    period = len(pattern)
    # LibRaw tells the two greens of a sensor apart, as 1 and 3.
    colors = [
        1 if color == 3 else color
        for color in (
            int(raw.raw_color(top + y, left + x))
            for y in range(period)
            for x in range(period)
        )
    ]
    black, white = _levels(raw)
    values = np.ascontiguousarray(raw.raw_image)
    return arciva_imaging.LinearPhoto.from_mosaic(
        values,
        values.shape[1],
        area,
        colors,
        black,
        white,
        _balance(raw),
        _color_matrix(raw, camera).tolist(),
        raw.sizes.flip,
    )


def _camera(thumbnail: Optional[RawPyThumbnail]) -> raw_colors.Camera:
    """Who made the photo. LibRaw knows it but rawpy does not tell."""
    if thumbnail is None or thumbnail.format != "jpeg":
        return raw_colors.UNKNOWN
    try:
        exif = Image.open(BytesIO(thumbnail.data), formats=["JPEG"]).getexif()
    except (OSError, ValueError, SyntaxError):
        return raw_colors.UNKNOWN
    return raw_colors.camera(str(exif.get(271, "")), str(exif.get(272, "")))


class SmallRaw(NamedTuple):
    """A RAW photo for previews with several profiles."""

    linear: arciva_imaging.LinearPhoto
    #: For the brightness, see ``LinearPhoto.finish``.
    reference: Optional[bytes]
    #: False if a similar camera had to stand in.
    colors_known: bool
    light: Optional[raw_colors.Light] = None


def _reference(thumbnail: Optional[RawPyThumbnail]) -> Optional[bytes]:
    """A small copy of the picture the camera made, to do what it did."""
    if thumbnail is None:
        return None
    try:
        if thumbnail.format == "jpeg":
            image = Image.open(BytesIO(thumbnail.data), formats=["JPEG"])
            # Much faster than reading all pixels.
            image.draft("RGB", (512, 512))
        else:
            size = (thumbnail.width or 0, thumbnail.height or 0)
            image = Image.frombytes("RGB", size, thumbnail.data)
        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail((512, 512), Image.Resampling.BOX)
    except (OSError, ValueError):
        return None
    buffer = BytesIO()
    image.save(buffer, "PPM")
    return buffer.getvalue()


class RawPyAdapter:
    """
    Adapter responsible for reading RAW files via ``rawpy``.

    The adapter wraps ``rawpy`` exceptions into :class:`RawPyAdapterError` to
    shield callers from the library specifics.  All numeric values are coerced
    into Python primitives to allow downstream serialization.
    """

    def read(self, path: Source) -> RawPyReadResult:
        """
        Read RAW information and embedded thumbnails from ``path``.

        Parameters
        ----------
        path : Source
            A RAW image.

        Returns
        -------
        RawPyReadResult
            Structured information extracted from the RAW container.

        Raises
        ------
        RawPyAdapterError
            Raised when ``rawpy`` is unavailable or fails to decode the file.
        """

        if rawpy is None:  # pragma: no cover - guarded import path
            raise RawPyAdapterError("rawpy is not installed")

        try:
            with _opened(path) as raw:
                sizes = raw.sizes
                width = self._to_int(getattr(sizes, "width", None))
                height = self._to_int(getattr(sizes, "height", None))
                raw_width = self._to_int(getattr(sizes, "raw_width", None))
                raw_height = self._to_int(getattr(sizes, "raw_height", None))
                flip = self._to_int(getattr(sizes, "flip", None))
                color_desc = self._decode_bytes(getattr(raw, "color_desc", b""))
                thumbnail = self._extract_thumbnail(raw)
                photo_size = _photo_area(sizes)[2:]
                if flip in (5, 6):
                    photo_size = photo_size[::-1]
        except (rawpy.LibRawError, ValueError) as exc:
            raise RawPyAdapterError(str(exc)) from exc

        return RawPyReadResult(
            width=width,
            height=height,
            raw_width=raw_width,
            raw_height=raw_height,
            flip=flip,
            color_description=color_desc,
            thumbnail=thumbnail,
            photo_size=photo_size,
        )

    def develop(
        self, path: Source, deep: bool = False, profile: Optional[str] = None
    ) -> bytes:
        """
        Develop a RAW file at full size, as bright as the picture of the camera.

        Files with a compression that LibRaw does not know, like the "High Efficiency"
        of Nikon, still contain that picture. It is used if it is large enough, and also
        for cameras by Sigma whose white balance LibRaw does not know.

        Parameters
        ----------
        path : Source
            A RAW image.
        deep : bool
            Whether to return 16 instead of 8 bits per color.
        profile : Optional[str]
            The camera profile, which gives the photo its look. By default, and if it
            does not exist, the standard one. JSON for values of the user, see
            ``raw_colors.for_photo``.

        Returns
        -------
        bytes
            Upright sRGB pixels as a binary PPM file, or the JPEG of the camera.
        """

        if rawpy is None:  # pragma: no cover - guarded import path
            raise RawPyAdapterError("rawpy is not installed")
        try:
            with _opened(path) as raw:
                thumbnail = self._extract_thumbnail(raw)
                picture = self._full_size_picture(raw, thumbnail)
                try:
                    raw.unpack()
                except rawpy.LibRawError:
                    if picture:
                        return picture
                    raise
                if picture and self._has_no_balance(raw):
                    return picture
                # Each photo takes all processor cores and up to 1 GB.
                with developing:
                    photo, reference = self._linear(raw, thumbnail)
                    light = _light(raw, _camera(thumbnail))
                    wanted = raw_colors.for_photo(profile, light)
                    return photo.finish(reference, deep, wanted)
        except (rawpy.LibRawError, ValueError) as exc:
            raise RawPyAdapterError(str(exc)) from exc

    def white_balance(
        self, path: Source
    ) -> Optional[tuple[list[float], list[list[float]]]]:
        """
        What the camera multiplied red, green and blue by, and its colors from XYZ.

        Parameters
        ----------
        path : Source
            A RAW image.

        Returns
        -------
        Optional[tuple[list[float], list[list[float]]]]
            None if nobody measured them for this camera.
        """

        if rawpy is None:  # pragma: no cover - guarded import path
            raise RawPyAdapterError("rawpy is not installed")
        try:
            with _opened(path) as raw:
                balance = [float(value) for value in raw.camera_whitebalance[:3]]
                from_xyz = _from_xyz(raw, _camera(self._extract_thumbnail(raw)))
        except (rawpy.LibRawError, ValueError) as exc:
            raise RawPyAdapterError(str(exc)) from exc
        if min(balance) <= 0 or from_xyz is None:
            return None
        return balance, from_xyz.tolist()

    def small(self, path: Source, long_edge: int) -> SmallRaw:
        """
        Read a RAW file for previews with several profiles.

        Parameters
        ----------
        path : Source
            A RAW image.
        long_edge : int
            The photo is at least this large, unless the file is smaller.

        Returns
        -------
        SmallRaw
            The colors and what else is needed to finish the photo.
        """

        if rawpy is None:  # pragma: no cover - guarded import path
            raise RawPyAdapterError("rawpy is not installed")
        try:
            with _opened(path) as raw:
                thumbnail = self._extract_thumbnail(raw)
                raw.unpack()
                if self._has_no_balance(raw):
                    raise RawPyAdapterError("the white balance is unknown")
                with developing:
                    photo, reference = self._linear(raw, thumbnail)
                    camera = _camera(thumbnail)
                    return SmallRaw(
                        photo.small(long_edge),
                        reference,
                        _knows_colors(raw, camera),
                        _light(raw, camera),
                    )
        except (rawpy.LibRawError, ValueError) as exc:
            raise RawPyAdapterError(str(exc)) from exc

    def chart(
        self, path: Source, wanted: str
    ) -> tuple[str, Optional[raw_colors.Light]]:
        """
        Find a color chart in a RAW file and read its patches.

        Parameters
        ----------
        path : Source
            A RAW image.
        wanted : str
            JSON, see ``chart::Wanted`` in native/.

        Returns
        -------
        tuple[str, Optional[raw_colors.Light]]
            JSON, see ``chart::Answer`` in native/, and the light in the photo.
        """

        if rawpy is None:  # pragma: no cover - guarded import path
            raise RawPyAdapterError("rawpy is not installed")
        try:
            with _opened(path) as raw:
                thumbnail = self._extract_thumbnail(raw)
                raw.unpack()
                if self._has_no_balance(raw):
                    raise RawPyAdapterError("the white balance is unknown")
                with developing:
                    photo, _ = self._linear(raw, thumbnail)
                    return photo.chart(wanted), _light(raw, _camera(thumbnail))
        except (rawpy.LibRawError, ValueError) as exc:
            raise RawPyAdapterError(str(exc)) from exc

    @staticmethod
    def _has_no_balance(raw: Any) -> bool:
        """Cameras by Sigma whose white balance LibRaw does not know."""
        red, _, blue = raw.camera_whitebalance[:3]
        return raw.raw_type == rawpy.RawType.Stack and not (red and blue)

    @staticmethod
    def _linear(
        raw: Any, thumbnail: Optional[RawPyThumbnail]
    ) -> tuple[arciva_imaging.LinearPhoto, Optional[bytes]]:
        """The photo without the errors of the lens, and the picture of the camera."""
        photo = linear_photo(raw, _camera(thumbnail))
        reference = _reference(thumbnail)
        if reference:
            photo = photo.corrected(reference) or photo
        return photo, reference

    @staticmethod
    def _full_size_picture(
        raw: Any, thumbnail: Optional[RawPyThumbnail]
    ) -> Optional[bytes]:
        """The JPEG of the camera, if it has about as many pixels as the sensor."""
        if thumbnail is None or thumbnail.format != "jpeg":
            return None
        try:
            size = Image.open(BytesIO(thumbnail.data), formats=["JPEG"]).size
        except (OSError, ValueError):
            return None
        full = max(raw.sizes.width, raw.sizes.height)
        return thumbnail.data if max(size) >= 0.9 * full else None

    @staticmethod
    def _to_int(value: Any) -> Optional[int]:
        """
        Attempt to coerce ``value`` into ``int``.

        Parameters
        ----------
        value : Any
            Numeric-like value returned by ``rawpy``.

        Returns
        -------
        Optional[int]
            Converted integer or ``None`` when coercion fails.
        """

        if value is None:
            return None
        try:
            return int(value)
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _decode_bytes(value: Any) -> Optional[str]:
        """
        Decode ``bytes`` values returned by ``rawpy`` helpers.

        Parameters
        ----------
        value : Any
            Potentially a ``bytes`` or ``bytearray`` instance representing
            textual data.

        Returns
        -------
        Optional[str]
            UTF-8 decoded string or ``None`` when decoding is not possible.
        """

        if isinstance(value, (bytes, bytearray)):
            decoded = value.decode("utf-8", errors="ignore").strip()
            return decoded or None
        return None

    def _extract_thumbnail(self, raw: Any) -> Optional[RawPyThumbnail]:
        """
        Extract an embedded thumbnail from an opened RAW instance.

        Parameters
        ----------
        raw : Any
            ``rawpy`` RAW object with the file already opened.

        Returns
        -------
        Optional[RawPyThumbnail]
            Thumbnail payload when available, otherwise ``None``.
        """

        try:
            thumb = raw.extract_thumb()
        except rawpy.LibRawNoThumbnailError:
            return None
        except rawpy.LibRawUnsupportedThumbnailError:
            return None

        thumb_format = getattr(
            thumb.format, "name", str(getattr(thumb, "format", ""))
        ).lower()
        pixels = getattr(thumb, "data", b"")
        data = bytes(pixels)
        # Bitmaps are arrays of rows.
        height, width = getattr(pixels, "shape", (None, None))[:2]
        if not data:
            return None
        return RawPyThumbnail(
            format=thumb_format, data=data, width=width, height=height
        )
