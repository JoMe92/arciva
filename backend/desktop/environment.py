"""Where the desktop application keeps its files, and the settings that follow."""

from __future__ import annotations

import json
import logging
import os
import re
import secrets
import shlex
import subprocess
import sys
from pathlib import Path
from typing import Any

logger = logging.getLogger("arciva.desktop")


def resources_dir() -> Path:
    """The files that came with the program."""
    bundled = getattr(sys, "_MEIPASS", None)
    return Path(bundled) if bundled else Path(__file__).resolve().parents[2]


def default_data_dir() -> Path:
    home = Path.home()
    if sys.platform == "win32":
        base = Path(os.environ.get("LOCALAPPDATA") or home / "AppData" / "Local")
        return base / "Arciva"
    if sys.platform == "darwin":
        return home / "Library" / "Application Support" / "Arciva"
    return Path(os.environ.get("XDG_DATA_HOME") or home / ".local/share") / "arciva"


class Preferences:
    """Choices that outlast the program, in a small JSON file."""

    def __init__(self, path: Path) -> None:
        self._path = path
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
        self._data: dict[str, Any] = data if isinstance(data, dict) else {}

    def get(self, name: str, default: Any = None) -> Any:
        return self._data.get(name, default)

    def set(self, name: str, value: Any) -> None:
        # Not above: it checks the native module, which a start should not wait for.
        from backend.app.files import replace_patiently

        self._data[name] = value
        partial = self._path.with_suffix(".tmp")
        partial.write_text(json.dumps(self._data, indent=2), encoding="utf-8")
        # The helper may be reading it.
        replace_patiently(partial, self._path)


def _secret_key(path: Path) -> str:
    """Kept, because all devices would have to log in again with another one."""
    try:
        key = path.read_text(encoding="utf-8").strip()
        if key:
            return key
    except FileNotFoundError:
        pass
    key = secrets.token_urlsafe(48)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as file:
        file.write(key)
    return key


def _exiftool(resources: Path) -> str | None:
    windows = resources / "exiftool" / "exiftool.exe"
    if windows.is_file():
        return str(windows)
    script = resources / "exiftool" / "exiftool"
    # Linux and macOS come with Perl. The file may have lost its permission to run.
    return f"perl {shlex.quote(str(script))}" if script.is_file() else None


def create_private(folder: Path) -> None:
    """Creates a folder that no other account of the computer can open.

    One that exists stays as it is, as it may be shared on purpose.
    """
    folder.parent.mkdir(parents=True, exist_ok=True)
    # Windows only knows this mode: the owner, the system and administrators. The other
    # systems let the group read, as backups may depend on that.
    is_windows = sys.platform == "win32"
    try:
        folder.mkdir(mode=0o700 if is_windows else 0o750)
    except FileExistsError:
        if not folder.is_dir():
            raise
        return
    if is_windows:
        _let_user_in(folder)


def _let_user_in(folder: Path) -> None:
    """If Arciva runs as administrator, the folder belongs to the group of them. The user
    could not open it at the next start without these rights."""
    programs = Path(os.environ.get("SYSTEMROOT", r"C:\Windows")) / "System32"
    options: dict[str, Any] = {
        "capture_output": True,
        "check": True,
        "creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0),
    }
    try:
        about = subprocess.run(
            [programs / "whoami.exe", "/user", "/fo", "csv", "/nh"], **options
        )
        # The name before it has another encoding, depending on the language.
        number = re.findall(rb"S-1-[0-9-]+", about.stdout)[-1].decode()
        subprocess.run(
            [programs / "icacls.exe", folder, "/grant", f"*{number}:(OI)(CI)F"],
            **options,
        )
    except (OSError, subprocess.SubprocessError, IndexError) as exc:
        logger.warning("the rights of %s stay as they are: %s", folder, exc)


def prepare(data_dir: Path, database_dir: Path | None = None) -> None:
    """Has to run before anything of ``backend.app`` is imported."""
    create_private(data_dir)
    resources = resources_dir()
    values = {
        # Not "prod", whose cookies need HTTPS.
        "APP_ENV": "desktop",
        "SECRET_KEY": _secret_key(data_dir / "secret.key"),
        "APP_DB_PATH": str((database_dir or data_dir / "db") / "arciva.db"),
        "APP_MEDIA_ROOT": str(data_dir / "media"),
        "LOGS_DIR": str(data_dir / "logs"),
        # A setting of another installation must not lead to its data.
        "DATABASE_URL": "",
        "REDIS_URL": "",
        "ALLOWED_ORIGINS": "[]",
        "ALLOW_LAN_FRONTEND_ORIGINS": "false",
    }
    os.environ.update(values)
    # Next to the database by default, but it does not move with it.
    os.environ.setdefault("AI_CONFIG_ROOT", str(data_dir / "db" / "ai"))
    os.environ.setdefault("MAX_UPLOAD_MB", "1000")
    frontend = resources / "frontend_dist"
    if not frontend.is_dir():
        frontend = resources / "frontend" / "dist"
    os.environ.setdefault("FRONTEND_DIST_DIR", str(frontend))
    exiftool = _exiftool(resources)
    if exiftool:
        os.environ.setdefault("EXIFTOOL_PATH", exiftool)


def prepare_helper(data_dir: Path) -> None:
    """The helper has no database and no photos of its own.

    The folders keep it away from those of the window, whose models it may use.
    """
    models = data_dir / "media" / "models"
    prepare(data_dir / "helper")
    os.environ.setdefault("EDIT_MODELS_DIR", str(models))
