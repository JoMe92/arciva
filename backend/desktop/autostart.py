"""Lets the helper start together with the computer, once its user has signed in."""

from __future__ import annotations

import os
import plistlib
import subprocess
import sys
from pathlib import Path

from backend.desktop.environment import resources_dir
from backend.desktop.linux import quoted

_NAME = "com.jome92.arciva.helper"
_WINDOWS_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
_WINDOWS_NAME = "Arciva helper"


def _program() -> list[str]:
    if getattr(sys, "frozen", False):
        return [sys.executable]
    return [sys.executable, "-m", "backend.desktop"]


def command(data_dir: Path, mode: str = "--background") -> list[str]:
    """What starts the helper, from the built program or from its source."""
    return [*_program(), "helper", mode, "--data-dir", str(data_dir)]


def window_command(data_dir: Path) -> list[str]:
    """Shows the window that is there already, if there is one."""
    return [*_program(), "--data-dir", str(data_dir)]


def _linux_file() -> Path:
    base = os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config"
    return Path(base) / "autostart" / "arciva-helper.desktop"


def _mac_file() -> Path:
    return Path.home() / "Library" / "LaunchAgents" / f"{_NAME}.plist"


def is_on() -> bool:
    if sys.platform == "win32":
        import winreg

        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, _WINDOWS_KEY) as key:
                winreg.QueryValueEx(key, _WINDOWS_NAME)
            return True
        except FileNotFoundError:
            return False
    return (_mac_file() if sys.platform == "darwin" else _linux_file()).is_file()


def turn_on(data_dir: Path) -> None:
    arguments = command(data_dir)
    if sys.platform == "win32":
        import winreg

        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, _WINDOWS_KEY) as key:
            line = subprocess.list2cmdline(arguments)
            winreg.SetValueEx(key, _WINDOWS_NAME, 0, winreg.REG_SZ, line)
        return
    if sys.platform == "darwin":
        path = _mac_file()
        data = plistlib.dumps(
            {
                "Label": _NAME,
                "ProgramArguments": arguments,
                "RunAtLoad": True,
                "ProcessType": "Background",
                "WorkingDirectory": str(resources_dir()),
            }
        )
    else:
        path = _linux_file()
        lines = [
            "[Desktop Entry]",
            "Type=Application",
            "Name=Arciva helper",
            "Comment=Works on the photos of another Arciva",
            "Exec=" + " ".join(quoted(part) for part in arguments),
            "Path=" + str(resources_dir()).replace("\\", "\\\\"),
            "NoDisplay=true",
        ]
        data = ("\n".join(lines) + "\n").encode("utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def turn_off() -> None:
    if sys.platform == "win32":
        import winreg

        try:
            with winreg.OpenKey(
                winreg.HKEY_CURRENT_USER, _WINDOWS_KEY, 0, winreg.KEY_SET_VALUE
            ) as key:
                winreg.DeleteValue(key, _WINDOWS_NAME)
        except FileNotFoundError:
            pass
        return
    path = _mac_file() if sys.platform == "darwin" else _linux_file()
    path.unlink(missing_ok=True)
