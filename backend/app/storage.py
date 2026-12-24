from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from uuid import UUID, uuid4
import errno
import hashlib
import logging
import os
import shutil

from .deps import get_settings
from .originals import OriginalsLocation, OriginalsUnavailable, location_for

logger = logging.getLogger("arciva.storage")

#: Keys of originals start with this, wherever the folder is.
ORIGINALS_KEY = "originals"
_COPY_BYTES = 1024 * 1024


def _checksum(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        while chunk := file.read(_COPY_BYTES):
            digest.update(chunk)
    return digest.hexdigest()


def same_content(first: Path, second: Path) -> bool:
    if first.stat().st_size != second.stat().st_size:
        return False
    return _checksum(first) == _checksum(second)


def copy_checked(source: Path, target: Path) -> None:
    """Copy to another disk. The target appears only when it is complete.

    Raises OSError, also if the copy differs.
    """
    partial = target.with_name(f".{target.name}.{uuid4().hex}.part")
    try:
        digest = hashlib.sha256()
        with source.open("rb") as reader, partial.open("xb") as writer:
            while chunk := reader.read(_COPY_BYTES):
                digest.update(chunk)
                writer.write(chunk)
            writer.flush()
            os.fsync(writer.fileno())
            if hasattr(os, "posix_fadvise"):
                # Otherwise the check may only see what is still in memory.
                os.posix_fadvise(writer.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
        if _checksum(partial) != digest.hexdigest():
            raise OSError(f"The copy of {source.name} differs from the file.")
        os.replace(partial, target)
    finally:
        try:
            partial.unlink(missing_ok=True)
        except OSError:
            # The drive is gone. What was copied so far is left there.
            logger.warning("copy_checked: %s is left over", partial)


@dataclass
class PosixStorage:
    root: Path
    uploads: Path
    originals: Path
    derivatives: Path
    exports: Path
    _extra_derivative_roots: list[Path] = field(default_factory=list)
    originals_chosen: bool = False

    @classmethod
    def from_env(cls) -> "PosixStorage":
        s = get_settings()
        root = Path(s.fs_root)
        uploads = Path(s.fs_uploads_dir)
        originals = Path(s.fs_originals_dir)
        derivatives = Path(s.fs_derivatives_dir)
        exports = Path(s.fs_exports_dir)
        extra_roots: list[Path] = []
        locations = getattr(s, "photo_store_locations", None)
        if isinstance(locations, list) and len(locations) > 1:
            for entry in locations[1:]:
                path_value = entry.get("path") if isinstance(entry, dict) else None
                if not isinstance(path_value, str):
                    continue
                extra_roots.append(Path(path_value) / "derivatives")
        return cls(
            root,
            uploads,
            originals,
            derivatives,
            exports,
            _extra_derivative_roots=extra_roots,
            originals_chosen=bool(getattr(s, "originals_dir", "")),
        )

    @property
    def location(self) -> OriginalsLocation:
        return location_for(self.originals, self.root, chosen=self.originals_chosen)

    def storage_key_for(self, path: Path) -> str:
        """
        Return a POSIX-style relative key for a path under the media root.

        The keys of originals do not change when their folder is moved.
        """
        if self.originals_chosen and path.is_relative_to(self.originals):
            parts = path.relative_to(self.originals).parts
            return PurePosixPath(ORIGINALS_KEY, *parts).as_posix()
        root_resolved = self.root.resolve()
        try:
            relative = (
                path.expanduser().resolve(strict=False).relative_to(root_resolved)
            )
        except ValueError as exc:
            raise ValueError(
                f"Path {path} is outside of the media root {self.root}"
            ) from exc
        return PurePosixPath(*relative.parts).as_posix()

    def path_from_key(self, storage_key: str | None) -> Path | None:
        """Raises ValueError, or OriginalsUnavailable while their drive is gone."""
        if not storage_key:
            return None
        raw = str(storage_key).strip()
        if not raw:
            return None
        if raw.startswith("file://"):
            raw = raw[7:]
        candidate = Path(raw)
        # Support legacy absolute paths for backwards compatibility.
        if candidate.is_absolute():
            try:
                candidate.relative_to(self.root.resolve())
            except ValueError:
                logger.warning(
                    "path_from_key: legacy path outside media root %s",
                    candidate,
                )
            return candidate
        posix_path = PurePosixPath(raw)
        if any(part == ".." for part in posix_path.parts):
            raise ValueError(f"Invalid storage key: {storage_key!r}")
        parts = [part for part in posix_path.parts if part not in {"", ".", "/"}]
        if not parts:
            raise ValueError(f"Invalid storage key: {storage_key!r}")
        if parts[0] == ORIGINALS_KEY:
            self.location.check()
            if self.originals_chosen:
                return self.originals.joinpath(*parts[1:])
        resolved = self.root
        for part in parts:
            resolved = resolved / part
        resolved = resolved.resolve(strict=False)
        try:
            resolved.relative_to(self.root.resolve())
        except ValueError as exc:
            raise ValueError(
                f"Resolved storage key escapes media root: {storage_key!r}"
            ) from exc
        return resolved

    def temp_path_for(self, asset_id: str) -> Path:
        return self.uploads / f"{asset_id}.upload"

    def part_path_for(self, asset_id: str) -> Path:
        """What arrived so far. Only a whole file gets the name of `temp_path_for`."""
        return self.temp_path_for(asset_id).with_suffix(".part")

    def remove_temp(self, asset_id: str | UUID) -> None:
        aid = str(asset_id)
        self.temp_path_for(aid).unlink(missing_ok=True)
        self.part_path_for(aid).unlink(missing_ok=True)

    def original_path_for(self, sha256_hex: str, ext: str) -> Path:
        """The name in earlier versions. See `services/original_places.py`."""
        if not ext.startswith("."):
            ext = f".{ext}"
        self.location.check()
        dest = self.originals / f"{sha256_hex}{ext}"
        dest.parent.mkdir(parents=True, exist_ok=True)
        return dest

    def move_to_originals(self, received: Path, target: Path) -> None:
        """Copies if they are on another disk, which takes a while.

        Raises OriginalsUnavailable, or OSError if the copy fails.
        """
        self.location.check_now()
        try:
            os.replace(received, target)
        except OSError as exc:
            if exc.errno != errno.EXDEV:
                raise
            copy_checked(received, target)
            received.unlink(missing_ok=True)

    def derivative_path(self, sha256_hex: str, variant: str, fmt: str) -> Path:
        p = self.derivatives / sha256_hex / f"{variant}.{fmt}"
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def derivative_roots(self) -> list[Path]:
        return [self.derivatives, *self._extra_derivative_roots]

    def find_derivative(self, sha256_hex: str, variant: str, fmt: str) -> Path | None:
        for root in self.derivative_roots:
            candidate = root / sha256_hex / f"{variant}.{fmt}"
            if candidate.exists():
                return candidate
        return None

    def derivative_names(self, sha256_hex: str) -> set[str]:
        """File names of all derivatives, much faster than asking for each one."""
        names: set[str] = set()
        for root in self.derivative_roots:
            try:
                names.update(os.listdir(f"{root}/{sha256_hex}"))
            except OSError:
                continue
        return names

    def edit_images(self, asset_id: UUID) -> Path:
        """The folder with the images that the edits of a photo refer to."""
        return self.root / "edits" / str(asset_id)

    def remove_edit_images(self, asset_id: UUID) -> None:
        shutil.rmtree(self.edit_images(asset_id), ignore_errors=True)

    def has_original(self, storage_key: str | None) -> bool:
        """An original that cannot be reached now is not gone."""
        try:
            path = self.path_from_key(storage_key)
        except ValueError:
            return False
        except OriginalsUnavailable:
            return True
        # An empty file only reserves the name for a photo that is on its way.
        return path is not None and path.is_file() and path.stat().st_size > 0

    def remove_original(self, storage_key: str | None) -> None:
        if not storage_key:
            return
        try:
            path = self.path_from_key(storage_key)
        except ValueError as exc:
            logger.warning(
                "remove_original: invalid storage key %s (%s)",
                storage_key,
                exc,
            )
            return
        if path is None:
            return
        if path.is_file():
            path.unlink(missing_ok=True)
        elif path.exists():
            try:
                path.unlink(missing_ok=True)
            except IsADirectoryError:
                shutil.rmtree(path, ignore_errors=True)

    def remove_derivatives(self, sha256_hex: str | None) -> None:
        if not sha256_hex:
            return
        for root in self.derivative_roots:
            shutil.rmtree(root / sha256_hex, ignore_errors=True)
