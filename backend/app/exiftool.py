"""One exiftool process that stays open, because starting it takes longer than
reading or writing the metadata of a photo."""

from __future__ import annotations

import json
import logging
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from collections import OrderedDict
from collections.abc import Callable, Iterable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import TYPE_CHECKING, Any
from uuid import UUID

from . import photo_owner
from .child_environment import without_secrets

if TYPE_CHECKING:
    from .exiftool_guard import Guard

logger = logging.getLogger("arciva.exiftool")

_READY = b"{ready}"
_ANSWER_SECONDS = 60
# The process needs about 30 MB, which a small computer can use otherwise.
_IDLE_SECONDS = 60
#: With a process of their own at the same time.
_MOST_ACCOUNTS = 2
_MOST_MEMORY = 2 * 1024**3
#: Photos have some kilobytes, and edited ones up to a few megabytes. A small file could
#: be prepared to become a very long answer, which the database would then keep.
_LONGEST_ANSWER = 16 * 1024**2
# Windows has its own encoding of names, and opens a console for each program.
FILE_NAME_OPTIONS = ["-charset", "filename=utf8"] if sys.platform == "win32" else []
#: Lets exiftool write the tags of Arciva. It has to be the first option.
OWN_TAGS = ["-config", str(Path(__file__).with_name("exiftool.config"))]
#: In every file that has them.
OWN_NAMESPACE = b"https://github.com/JoMe92/arciva/ns/"
#: Those from the first up to, but without, the second run code from a prepared photo
#: when they copy its tags (CVE-2026-151084). Debian 13 has one of them.
_UNSAFE_VERSIONS = ((13, 20), (13, 68))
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


def _copies_tags(arguments: list[str]) -> bool:
    return any(argument.lower().startswith("-tagsfromfile") for argument in arguments)


@contextmanager
def _without_percent_signs(
    arguments: list[str], reads: Iterable[Path]
) -> Iterator[tuple[list[str], list[Path]]]:
    """exiftool puts other text in the place of "%f" or "%20d" in the name of a file whose
    tags it copies, and knows no way to write a percent sign. It gets a copy instead."""
    arguments, reads = list(arguments), list(reads)
    places = [
        place
        for place, option in enumerate(arguments[:-1], start=1)
        if _copies_tags([option]) and "%" in arguments[place]
    ]
    if not places:
        yield arguments, reads
        return
    with tempfile.TemporaryDirectory(prefix="arciva-tags-") as folder:
        for place in places:
            source = Path(arguments[place])
            suffix = "" if "%" in source.suffix else source.suffix
            copy = Path(folder).absolute() / f"{place}{suffix}"
            shutil.copyfile(source, copy)
            arguments[place] = str(copy)
            reads.append(copy)
        yield arguments, reads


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
        self._guard: Guard | None = None
        self._version = (0, 0)
        self._idle: threading.Timer | None = None
        self._is_retired = False

    def read(self, path: Path) -> dict[str, Any]:
        """All tags of a file. Raises ``FileNotFoundError`` without exiftool."""
        # Absolute, so that a name never looks like an option.
        path = path.absolute()
        answer = self.run(["-json", "-G", "-n", str(path)], reads=[path])
        try:
            entry = json.loads(answer)[0]
        except (ValueError, IndexError) as exc:
            raise ExifToolError("No answer for the file") from exc
        if "ExifTool:Error" in entry:
            raise ExifToolError(str(entry["ExifTool:Error"]))
        return entry

    def run(
        self,
        arguments: list[str],
        *,
        reads: Iterable[Path] = (),
        writes: Iterable[Path] = (),
    ) -> bytes:
        """What exiftool prints for the arguments, with its warnings and errors if
        ``messages`` was chosen.

        On Linux, it cannot open other files than these, which need absolute paths.
        """
        # Every line is an argument.
        if any("\n" in argument for argument in arguments):
            raise ExifToolError("Unsupported file name")
        with _without_percent_signs(arguments, reads) as (arguments, reads):
            return self._run(arguments, reads, writes)

    def _run(
        self, arguments: list[str], reads: Iterable[Path], writes: Iterable[Path]
    ) -> bytes:
        with self._lock:
            if self._idle:
                self._idle.cancel()
            try:
                if self._process is None or self._process.poll() is not None:
                    self._stop()
                    self._start()
                if _copies_tags(arguments):
                    self._check_version()
                answer = self._ask(arguments, reads, writes)
            except (OSError, ExifToolError):
                self._stop()
                raise
            if self._is_retired:
                self._stop()
            else:
                self._idle = threading.Timer(self._idle_seconds, self.close)
                self._idle.daemon = True
                self._idle.start()
        return answer

    def close(self) -> None:
        with self._lock:
            self._stop()

    def retire(self) -> None:
        """Whoever has got it already can still use it, but no process stays."""
        with self._lock:
            self._is_retired = True
            self._stop()

    def _check_version(self) -> None:
        first, fixed = _UNSAFE_VERSIONS
        if first <= self._version < fixed:
            logger.error(
                "exiftool %d.%d can run code from a prepared photo. Exported photos "
                "get no metadata until you install version %d.%d or newer.",
                *self._version,
                *fixed,
            )
            raise ExifToolError("This version of exiftool is not safe. Update it.")

    def _start(self) -> None:
        command = [*self._command(), "-stay_open", "True", "-@", "-"]
        options: dict[str, Any] = {
            "stdin": subprocess.PIPE,
            "stdout": subprocess.PIPE,
            "stderr": subprocess.STDOUT if self._messages else subprocess.DEVNULL,
            "creationflags": NO_CONSOLE,
            "env": without_secrets(),
        }
        # The desktop application has no Python that could start another program.
        if sys.platform == "linux" and not getattr(sys, "frozen", False):
            from . import exiftool_guard

            program = shutil.which(command[0])
            if program is None:
                raise FileNotFoundError(command[0])
            command[0] = str(Path(program).absolute())
            self._process, self._guard = exiftool_guard.start(command, **options)
        else:
            self._process = subprocess.Popen(command, **options)
        _limit_memory(self._process)
        answer = self._ask(["-ver"]).decode(errors="replace")
        found = re.search(r"^(\d+)\.(\d+)", answer, re.MULTILINE)
        if not found:
            raise ExifToolError("exiftool does not tell its version")
        self._version = int(found[1]), int(found[2])
        if self._guard:
            self._guard.end_start()

    def _ask(
        self,
        arguments: list[str],
        reads: Iterable[Path] = (),
        writes: Iterable[Path] = (),
    ) -> bytes:
        process = self._process
        assert process and process.stdin and process.stdout
        if self._guard:
            self._guard.allow(reads, writes)
        # Ends the reading below if a file makes exiftool hang.
        watchdog = threading.Timer(self._answer_seconds, process.kill)
        watchdog.start()
        try:
            process.stdin.write(
                "\n".join([*FILE_NAME_OPTIONS, *arguments, "-execute\n"]).encode()
            )
            process.stdin.flush()
            lines: list[bytes] = []
            left = _LONGEST_ANSWER
            while line := process.stdout.readline(left):
                # Windows ends lines with \r\n.
                if line.rstrip() == _READY:
                    return b"".join(lines)
                lines.append(line)
                left -= len(line)
                if left <= 0:
                    raise ExifToolError("The file has too much metadata")
        finally:
            watchdog.cancel()
            if self._guard:
                self._guard.allow()
        raise ExifToolError("exiftool stopped")

    def _stop(self) -> None:
        process, self._process, self._guard = self._process, None, None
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


class ExifToolPool:
    """An `ExifTool` for each account whose photos it reads, see `photo_owner`."""

    def __init__(self, command: Callable[[], list[str]], messages: bool = False):
        self._command = command
        self._messages = messages
        self._lock = threading.Lock()
        self._tools: OrderedDict[UUID, ExifTool] = OrderedDict()

    def read(self, path: Path) -> dict[str, Any]:
        with self._of_owner() as tool:
            return tool.read(path)

    def run(
        self,
        arguments: list[str],
        *,
        reads: Iterable[Path] = (),
        writes: Iterable[Path] = (),
    ) -> bytes:
        with self._of_owner() as tool:
            return tool.run(arguments, reads=reads, writes=writes)

    def close(self) -> None:
        with self._lock:
            tools, self._tools = self._tools, OrderedDict()
        for tool in tools.values():
            tool.close()

    @contextmanager
    def _of_owner(self) -> Iterator[ExifTool]:
        owner = photo_owner.current()
        if owner is None:
            tool = ExifTool(self._command, messages=self._messages)
            try:
                yield tool
            finally:
                tool.close()
            return
        longest_unused = None
        with self._lock:
            tool = self._tools.pop(owner, None)
            if tool is None:
                tool = ExifTool(self._command, messages=self._messages)
                if len(self._tools) >= _MOST_ACCOUNTS:
                    _, longest_unused = self._tools.popitem(last=False)
            self._tools[owner] = tool
        if longest_unused:
            # Waits until it has finished its photo.
            longest_unused.retire()
        yield tool
