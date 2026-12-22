from __future__ import annotations

import hashlib
import json
import os
import shlex
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional, Sequence, Tuple

from PIL import Image

from .deps import get_settings


def upright_size(image: Image.Image) -> tuple[int, int]:
    """Size after applying the EXIF orientation."""
    width, height = image.size
    # Orientations 5 to 8 turn the photo by 90 degrees.
    if image.getexif().get(274, 1) in {5, 6, 7, 8}:
        return height, width
    return width, height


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
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _command_from_raw(raw: str) -> Optional[list[str]]:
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
        with Image.open(path) as im:
            width, height = upright_size(im)
            if taken_at is None:
                try:
                    exif = im.getexif()
                    dt = exif.get(36867) or exif.get(
                        306
                    )  # DateTimeOriginal or DateTime
                    taken_at = _parse_exif_datetime(dt)
                except Exception:  # pragma: no cover - best effort
                    warnings.append("EXIF_PIL_PARSE_FAILED")
    except Exception:  # pragma: no cover - best effort
        warnings.append("EXIF_PIL_LOAD_FAILED")

    cmd: Sequence[str] = _get_exiftool_cmd() + [
        "-json",
        "-G",
        "-n",
        str(path),
    ]
    try:
        proc = subprocess.run(
            cmd,
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        parsed = json.loads(proc.stdout or "[]")
        if isinstance(parsed, list) and parsed:
            entry = parsed[0]
            if isinstance(entry, dict):
                # Remove the absolute path to avoid leaking server filesystem
                # details
                entry.pop("SourceFile", None)
                metadata = entry
                if taken_at is None:
                    taken_at = (
                        _parse_exif_datetime(entry.get("EXIF:DateTimeOriginal"))
                        or _parse_exif_datetime(entry.get("EXIF:CreateDate"))
                        or _parse_exif_datetime(
                            entry.get("MakerNotes:DateTimeOriginal")
                        )
                        or _parse_exif_datetime(entry.get("QuickTime:CreateDate"))
                        or _parse_exif_datetime(entry.get("XMP:CreateDate"))
                        or _parse_exif_datetime(entry.get("IPTC:DateCreated"))
                    )
        else:
            warnings.append("EXIF_NO_DATA")
    except FileNotFoundError:
        warnings.append("EXIFTOOL_NOT_INSTALLED")
    except subprocess.CalledProcessError:  # pragma: no cover - best effort
        warnings.append("EXIFTOOL_ERROR")
    except json.JSONDecodeError:  # pragma: no cover - best effort
        warnings.append("EXIFTOOL_JSON_ERROR")

    return taken_at, (width, height), metadata, warnings
