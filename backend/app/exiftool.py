"""One exiftool process that stays open, because starting it takes longer than
reading or writing the metadata of a photo."""

from __future__ import annotations

import json
import logging
import re
import shutil
import subprocess
import sys
import threading
from pathlib import Path
from typing import Any, Callable

from .child_environment import without_secrets

logger = logging.getLogger("arciva.exiftool")

_READY = b"{ready}"
_ANSWER_SECONDS = 60
# The process needs about 30 MB, which a small computer can use otherwise.
_IDLE_SECONDS = 60
_MOST_MEMORY = 2 * 1024**3
# Windows has its own encoding of names, and opens a console for each program.
FILE_NAME_OPTIONS = ["-charset", "filename=utf8"] if sys.platform == "win32" else []
#: Lets exiftool write the tags of Arciva. It has to be the first option.
OWN_TAGS = ["-config", str(Path(__file__).with_name("exiftool.config"))]
#: In every file that has them.
OWN_NAMESPACE = b"https://github.com/JoMe92/arciva/ns/"
#: Those from the first up to, but without, the second run code from a prepared photo when
#: they copy its tags (CVE-2026-151084). Debian 13 has one of them.
_UNSAFE_VERSIONS = ((13, 20), (13, 68))
_START = Path(__file__).with_name("exiftool_start.py")
NO_CONSOLE = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def _limit_memory(process: subprocess.Popen) -> None:
    """A prepared file could ask for all of it. Only Linux limits a running program."""
    if sys.platform == "linux":
        import resource

        try:
            resource.prlimit(process.pid, resource.RLIMIT_AS, (_MOST_MEMORY,) * 2)
        except (OSError, ValueError):
            logger.warning("exiftool runs without a limit for its memory")


class ExifToolError(RuntimeError):
    """exiftool cannot read the file or has stopped."""


def _without_connections(command: list[str]) -> list[str]:
    # The desktop application has no Python that could start another program.
    if sys.platform != "linux" or getattr(sys, "frozen", False):
        return command
    if shutil.which(command[0]) is None:
        raise FileNotFoundError(command[0])
    return [sys.executable, "-I", "-S", str(_START), *command]


def _copies_tags(arguments: list[str]) -> bool:
    return any(argument.lower().startswith("-tagsfromfile") for argument in arguments)


class ExifTool:
    """Thread-safe. The process starts with the first request, stops when idle, and
    is replaced if it fails."""

    def __init__(
        self,
        command: Callable[[], list[str]],
        answer_seconds: float = _ANSWER_SECONDS,
        idle_seconds: float = _IDLE_SECONDS,
        messages: bool = False,
    ) -> None:
        self._command = command
        self._answer_seconds = answer_seconds
        self._idle_seconds = idle_seconds
        self._messages = messages
        self._lock = threading.Lock()
        self._process: subprocess.Popen[bytes] | None = None
        self._idle: threading.Timer | None = None
        self._can_copy: bool | None = None

    def read(self, path: Path) -> dict[str, Any]:
        """All tags of a file. Raises ``FileNotFoundError`` without exiftool."""
        # Absolute, so that a name never looks like an option.
        answer = self.run(["-json", "-G", "-n", str(path.absolute())])
        try:
            entry = json.loads(answer)[0]
        except (ValueError, IndexError) as exc:
            raise ExifToolError("No answer for the file") from exc
        if "ExifTool:Error" in entry:
            raise ExifToolError(str(entry["ExifTool:Error"]))
        return entry

    def run(self, arguments: list[str]) -> bytes:
        """What exiftool prints for the arguments, with its warnings and errors if
        ``messages`` was chosen."""
        # Every line is an argument.
        if any("\n" in argument for argument in arguments):
            raise ExifToolError("Unsupported file name")
        with self._lock:
            if self._idle:
                self._idle.cancel()
            try:
                if _copies_tags(arguments):
                    self._check_version()
                answer = self._ask(arguments)
            except (OSError, ExifToolError):
                self._stop()
                raise
            self._idle = threading.Timer(self._idle_seconds, self.close)
            self._idle.daemon = True
            self._idle.start()
        return answer

    def close(self) -> None:
        with self._lock:
            self._stop()

    def _check_version(self) -> None:
        if self._can_copy is None:
            answer = self._ask(["-ver"]).decode(errors="replace")
            found = re.search(r"^(\d+)\.(\d+)", answer, re.MULTILINE)
            if not found:
                raise ExifToolError("exiftool does not tell its version")
            first, fixed = _UNSAFE_VERSIONS
            self._can_copy = not first <= (int(found[1]), int(found[2])) < fixed
            if not self._can_copy:
                logger.error(
                    "exiftool %s can run code from a prepared photo. Exported photos "
                    "get no metadata until you install version %d.%d or newer.",
                    found[0],
                    *fixed,
                )
        if not self._can_copy:
            raise ExifToolError("This version of exiftool is not safe. Update it.")

    def _ask(self, arguments: list[str]) -> bytes:
        process = self._process
        if process is None or process.poll() is not None:
            process = self._process = subprocess.Popen(
                _without_connections(
                    [*self._command(), "-stay_open", "True", "-@", "-"]
                ),
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT if self._messages else subprocess.DEVNULL,
                creationflags=NO_CONSOLE,
                env=without_secrets(),
            )
            _limit_memory(process)
        assert process.stdin and process.stdout
        # Ends the reading below if a file makes exiftool hang.
        watchdog = threading.Timer(self._answer_seconds, process.kill)
        watchdog.start()
        try:
            process.stdin.write(
                "\n".join([*FILE_NAME_OPTIONS, *arguments, "-execute\n"]).encode()
            )
            process.stdin.flush()
            lines: list[bytes] = []
            for line in process.stdout:
                # Windows ends lines with \r\n.
                if line.rstrip() == _READY:
                    return b"".join(lines)
                lines.append(line)
        finally:
            watchdog.cancel()
        raise ExifToolError("exiftool stopped")

    def _stop(self) -> None:
        process, self._process = self._process, None
        if process is None:
            return
        process.kill()
        process.wait()
        for stream in (process.stdin, process.stdout):
            try:
                if stream:
                    stream.close()
            except OSError:
                pass
