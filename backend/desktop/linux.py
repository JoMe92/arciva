"""What the window and the desktop need on Linux only."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

from backend.desktop.environment import resources_dir


def icon_path() -> Path:
    resources = resources_dir()
    for folder in ("frontend_dist", "frontend/dist", "frontend/public"):
        icon = resources / folder / "icons" / "icon-512.png"
        if icon.is_file():
            return icon
    raise FileNotFoundError("The program has no icon.")


def let_downloads_work() -> None:
    """pywebview 6.2 asks Qt 6 for a function that only Qt 5 had, and loses the file.

    Raises ImportError if the libraries of a desktop are missing.
    """
    from PySide6.QtCore import QStandardPaths
    from PySide6.QtWidgets import QFileDialog
    from webview.platforms import qt

    downloads = QStandardPaths.StandardLocation.DownloadLocation
    folder = Path(QStandardPaths.writableLocation(downloads))
    if not folder.is_dir():
        folder = Path.home()

    def save(window: Any, download: Any) -> None:
        nonlocal folder
        path, _ = QFileDialog.getSaveFileName(
            window, "", str(folder / download.suggestedFileName())
        )
        if not path:
            download.cancel()
            return
        folder = Path(path).parent
        download.setDownloadDirectory(str(folder))
        download.setDownloadFileName(Path(path).name)
        download.accept()

    qt.BrowserView.on_download_requested = save


def _quoted(value: str) -> str:
    """An argument as the specification of desktop entries wants it."""
    for character in '\\"`$':
        value = value.replace(character, "\\" + character)
    # The value of a key is unescaped once more before the arguments are read.
    return '"' + value.replace("\\", "\\\\").replace("%", "%%") + '"'


def add_to_menu() -> Path:
    """Adds this copy of the program to the menu of the user."""
    base = os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share"
    entry = Path(base) / "applications" / "arciva.desktop"
    command = _quoted(sys.executable)
    lines = [
        "[Desktop Entry]",
        "Type=Application",
        "Name=Arciva",
        "Comment=Photo archive",
        f"Exec={command}",
        "Icon=" + str(icon_path()).replace("\\", "\\\\"),
        "Categories=Graphics;Photography;",
        "StartupWMClass=arciva",
    ]
    entry.parent.mkdir(parents=True, exist_ok=True)
    entry.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return entry
