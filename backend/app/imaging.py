from __future__ import annotations

import atexit
import hashlib
import io
import logging
import os
import shlex
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping, Optional, Tuple

from PIL import ExifTags, Image

from .deps import get_settings
from .exiftool import ExifToolError, ExifToolPool

logger = logging.getLogger("arciva.imaging")

#: Pillow knows many more, each with a library that could have an error.
_SIMPLE_FORMATS = ["JPEG", "MPO", "PNG", "TIFF", "WEBP", "GIF", "BMP"]


def upright_size(image: Image.Image) -> tuple[int, int]:
    """Size after applying the EXIF orientation."""
    width, height = image.size
    # Orientations 5 to 8 turn the photo by 90 degrees.
    if image.getexif().get(274, 1) in {5, 6, 7, 8}:
        return height, width
    return width, height


def common_jpeg(data: bytes) -> bytes:
    """The picture in the JPEG layout that every program reads.

    Ours have a scan per color, which saves space and works in browsers, but OpenAI
    decodes them to green stripes.
    """
    target = io.BytesIO()
    with Image.open(io.BytesIO(data)) as image:
        image.convert("RGB").save(target, "JPEG", quality=92)
    return target.getvalue()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb", buffering=1024 * 1024) as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _parse_exif_datetime(value: Optional[Any]) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, list):
        if not value:
            return None
        value = value[0]
    value = str(value).strip()
    if not value or value in {"0000:00:00 00:00:00", "0000:00:00 00:00:00Z"}:
        return None
    # exiftool commonly returns YYYY:MM:DD HH:MM:SS[.fff][TZ]
    if len(value) >= 10 and value[4] == ":" and value[7] == ":":
        value = value.replace(":", "-", 2)
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return None
    # The time on the camera's clock, whatever its time zone was. Stored as UTC, and
    # shown without converting it.
    return dt.replace(tzinfo=timezone.utc)


def _command_from_raw(raw: str) -> Optional[list[str]]:
    # A path as it is, which may have spaces and the separators of Windows.
    if Path(raw).is_file():
        return [raw]
    parts = shlex.split(raw)
    if not parts:
        return None
    exe = parts[0]
    exe_path = Path(exe)
    if exe_path.is_file():
        return parts
    resolved = shutil.which(exe)
    if resolved:
        parts[0] = resolved
        return parts
    if exe_path.is_absolute():
        return None
    candidate = Path.cwd() / exe
    if candidate.is_file():
        parts[0] = str(candidate)
        return parts
    return None


def _iter_exiftool_candidates() -> Iterable[str]:
    env_override = os.environ.get("EXIFTOOL_PATH")
    if env_override:
        yield env_override
    settings = get_settings()
    if settings.exiftool_path:
        yield settings.exiftool_path
    repo_root = Path(__file__).resolve().parents[2]
    pixi_envs = repo_root / ".pixi" / "envs"
    if pixi_envs.exists():
        for candidate in pixi_envs.glob("*/bin/exiftool"):
            yield str(candidate)
    yield "exiftool"


_EXIFTOOL_CMD: Optional[list[str]] = None


def _get_exiftool_cmd() -> list[str]:
    global _EXIFTOOL_CMD
    if _EXIFTOOL_CMD is not None:
        return list(_EXIFTOOL_CMD)

    for raw in _iter_exiftool_candidates():
        cmd = _command_from_raw(raw)
        if cmd:
            _EXIFTOOL_CMD = cmd
            break
    else:
        _EXIFTOOL_CMD = ["exiftool"]
    return list(_EXIFTOOL_CMD)


_EXIFTOOL = ExifToolPool(_get_exiftool_cmd)
atexit.register(_EXIFTOOL.close)


def run_exiftool(
    arguments: list[str], *, reads: Iterable[Path], writes: Iterable[Path]
) -> bytes:
    """Raises OSError without exiftool, and ExifToolError."""
    return _EXIFTOOL.run(arguments, reads=reads, writes=writes)


# From the time the camera noted to dates that programs may have written.
CAPTURE_DATE_TAGS = (
    "EXIF:DateTimeOriginal",
    "EXIF:CreateDate",
    "MakerNotes:DateTimeOriginal",
    "XMP:DateTimeOriginal",
    # Phones note the time on the clock here, and the one in UTC in the next.
    "QuickTime:CreationDate",
    "XML:CreationDateValue",
    "QuickTime:CreateDate",
    "XMP:CreateDate",
    "IPTC:DateCreated",
    # The last change. Some programs write no other date.
    "EXIF:ModifyDate",
)


def capture_date(metadata: Mapping[str, Any]) -> Optional[datetime]:
    """When a photo was taken, from the tags exiftool found."""
    dates = (_parse_exif_datetime(metadata.get(tag)) for tag in CAPTURE_DATE_TAGS)
    return next((date for date in dates if date), None)


def read_exif(
    path: Path,
) -> tuple[
    Optional[datetime],
    Tuple[Optional[int], Optional[int]],
    Optional[dict[str, Any]],
    list[str],
]:
    """Read EXIF metadata for the asset.

    Returns (taken_at, (width, height), metadata_json, warnings).
    Metadata is populated from exiftool when available. Width/height
    are orientation-aware. Only the file header is read, no pixels.
    """
    width: Optional[int] = None
    height: Optional[int] = None
    taken_at: Optional[datetime] = None
    metadata: Optional[dict[str, Any]] = None
    warnings: list[str] = []

    try:
        # Only the header. Formats that need other libraries are read by `decoding`.
        with Image.open(path, formats=_SIMPLE_FORMATS) as im:
            width, height = upright_size(im)
            exif = im.getexif()
            details = exif.get_ifd(ExifTags.IFD.Exif)
            taken_at = (
                _parse_exif_datetime(details.get(ExifTags.Base.DateTimeOriginal))
                or _parse_exif_datetime(details.get(ExifTags.Base.DateTimeDigitized))
                or _parse_exif_datetime(exif.get(ExifTags.Base.DateTime))
            )
        readable = True
    except Exception:  # pragma: no cover - best effort
        readable = False

    try:
        metadata = _EXIFTOOL.read(path)
        # The absolute path is a detail of the server.
        metadata.pop("SourceFile", None)
        taken_at = capture_date(metadata) or taken_at
    except FileNotFoundError:
        warnings.append("EXIFTOOL_NOT_INSTALLED")
    except (OSError, ExifToolError) as exc:
        logger.warning("exiftool cannot read %s: %s", path, exc)
        warnings.append("EXIFTOOL_ERROR")
    # Pillow does not know RAW files, which is no problem as long as exiftool does.
    if not readable and not metadata:
        warnings.append("EXIF_PIL_LOAD_FAILED")

    return taken_at, (width, height), metadata, warnings
