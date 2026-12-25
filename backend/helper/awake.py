"""Keeps the computer from falling asleep while it works. Its user still may do it."""

from __future__ import annotations

import logging
import shutil
import subprocess
import sys
import threading

logger = logging.getLogger("arciva.helper")

_CONTINUOUS = 0x80000000
_SYSTEM_REQUIRED = 0x00000001


class Awake:
    def __init__(self) -> None:
        self._on = False
        self._end: threading.Event | None = None
        self._process: subprocess.Popen[bytes] | None = None

    def set(self, on: bool) -> None:
        if on == self._on:
            return
        self._on = on
        try:
            if sys.platform == "win32":
                self._windows(on)
            else:
                self._program(on)
        except OSError as exc:
            logger.warning("this computer may fall asleep while it works: %s", exc)

    def _windows(self, on: bool) -> None:
        if not on:
            if self._end:
                self._end.set()
            return
        end = self._end = threading.Event()

        def hold() -> None:
            import ctypes

            # Counts for the thread that calls it, as long as that lives.
            call = ctypes.windll.kernel32.SetThreadExecutionState  # type: ignore
            call(_CONTINUOUS | _SYSTEM_REQUIRED)
            end.wait()
            call(_CONTINUOUS)

        threading.Thread(target=hold, name="awake", daemon=True).start()

    def _program(self, on: bool) -> None:
        if not on:
            if self._process:
                self._process.terminate()
                self._process.wait()
                self._process = None
            return
        # Both end together with the program they start, which waits for its input.
        for command in (
            ["caffeinate", "-i", "cat"],
            [
                "systemd-inhibit",
                "--what=sleep:idle",
                "--who=Arciva",
                "--why=Working on photos",
                "cat",
            ],
        ):
            if shutil.which(command[0]):
                self._process = subprocess.Popen(
                    command,
                    stdin=subprocess.PIPE,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                return
