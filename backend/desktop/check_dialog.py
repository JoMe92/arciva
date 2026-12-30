"""Exercises the native dialogs for `--check-window`.

Only a real window shows whether the dialogs open and their answers arrive.
"""

from __future__ import annotations

import os
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

_SECONDS = 60


def _press_on_windows(*, cancel: bool = False) -> bool:
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.WinDLL("user32")
    kind = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.EnumWindows.argtypes = (kind, wintypes.LPARAM)
    user32.PostMessageW.argtypes = (
        wintypes.HWND,
        wintypes.UINT,
        wintypes.WPARAM,
        wintypes.LPARAM,
    )
    found: list[int] = []

    def look(window: int, _: int) -> bool:
        owner = wintypes.DWORD()
        user32.GetWindowThreadProcessId(wintypes.HWND(window), ctypes.byref(owner))
        name = ctypes.create_unicode_buffer(64)
        user32.GetClassNameW(wintypes.HWND(window), name, 64)
        # The class of all dialogs.
        if owner.value == os.getpid() and name.value == "#32770":
            if user32.IsWindowVisible(wintypes.HWND(window)):
                found.append(window)
        return True

    user32.EnumWindows(kind(look), 0)
    for window in found:
        # WM_COMMAND with IDCANCEL or IDOK
        user32.PostMessageW(window, 0x0111, 2 if cancel else 1, 0)
    return bool(found)


def _press_on_linux(*, cancel: bool = False) -> bool:
    from qtpy.QtCore import QTimer
    from qtpy.QtWidgets import QApplication, QFileDialog, QMessageBox

    pressed: list[bool] = []
    answered = threading.Event()

    def press() -> None:
        dialog = QApplication.activeModalWidget()
        if cancel and isinstance(dialog, QMessageBox):
            dialog.defaultButton().click()
            pressed.append(True)
        elif not cancel and isinstance(dialog, QFileDialog):
            dialog.accept()
            pressed.append(True)
        answered.set()

    # Widgets belong to the thread of the window.
    QTimer.singleShot(0, QApplication.instance(), press)
    answered.wait(10)
    return bool(pressed)


def check_dialog(ask: Callable[[str], str | None], folder: Path) -> bool:
    """Whether the dialog opens in a folder, and hands it over."""
    if sys.platform == "darwin":
        # Its dialog runs in a process of the system, which nobody can press there.
        return True
    press = _press_on_windows if sys.platform == "win32" else _press_on_linux
    answer: list[str | None] = []
    thread = threading.Thread(target=lambda: answer.append(ask(str(folder))))
    thread.daemon = True
    thread.start()
    opened = False
    end = time.monotonic() + _SECONDS
    while thread.is_alive() and time.monotonic() < end:
        # It takes a moment until it knows its folder.
        thread.join(2)
        opened = thread.is_alive() and press() or opened
    print(f"Dialog opened: {opened}, answered: {answer}", flush=True)
    return bool(opened and answer and answer[0] and folder.samefile(answer[0]))


def check_closing(window: Any) -> bool:
    """Keep working in the same page after cancelling a real window close."""
    if sys.platform not in ("win32", "linux"):
        return True
    press = _press_on_windows if sys.platform == "win32" else _press_on_linux
    window.run_js(
        """window.addEventListener('beforeunload', event => {
            event.preventDefault()
            window.checkedClose = 'asked'
        }, { once: true })"""
    )
    window.destroy()
    end = time.monotonic() + _SECONDS
    while time.monotonic() < end and not window.events.closed.wait(0.1):
        if press(cancel=True):
            return window.run_js("window.checkedClose") == "asked"
    return False
