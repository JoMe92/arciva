"""What exiftool may do, as it reads files that anybody can prepare."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

from backend.app import exiftool
from backend.app.exiftool import ExifTool, ExifToolError

COPY = ["-tagsFromFile", "/a.jpg", "-all:all", "/b.jpg"]

# Answers like exiftool, and prints everything it is asked.
_FAKE = """
import sys
asked = []
for line in sys.stdin:
    line = line.rstrip()
    if line != "-execute":
        asked.append(line)
        continue
    print("{version}" if asked[-1] == "-ver" else "|".join(asked))
    print("{{ready}}", flush=True)
    asked = []
"""


def _tool(version: str) -> ExifTool:
    code = _FAKE.format(version=version)
    return ExifTool(lambda: [sys.executable, "-c", code])


def _sent(answer: bytes) -> list[str]:
    """What the tool was asked, without what is added on Windows."""
    return answer.decode().strip().split("|")[len(exiftool.FILE_NAME_OPTIONS) :]


@pytest.mark.parametrize("version", ["13.20", "13.25", "13.67"])
def test_unsafe_versions_copy_no_tags(version):
    tool = _tool(version)
    try:
        for _ in range(2):
            with pytest.raises(ExifToolError, match="not safe"):
                tool.run(COPY)
        # Reading and writing still work.
        assert _sent(tool.run(["-json", "/a.jpg"])) == ["-json", "/a.jpg"]
    finally:
        tool.close()


@pytest.mark.parametrize("version", ["12.76", "13.10", "13.68", "13.70", "14.01"])
def test_safe_versions_copy_tags(version):
    tool = _tool(version)
    try:
        assert _sent(tool.run(COPY)) == COPY
    finally:
        tool.close()


@pytest.mark.skipif(sys.platform != "linux", reason="only Linux has seccomp")
@pytest.mark.parametrize(
    "attempt",
    [
        "import socket; socket.socket()",
        "import socket; socket.socket(socket.AF_UNIX)",
        "import socket; socket.socketpair()",
        # Programs that it starts have no more rights.
        "import subprocess, sys; subprocess.run([sys.executable, '-c', "
        "'import socket; socket.socket()'], check=True)",
    ],
)
def test_it_has_no_connections(attempt):
    start = Path(exiftool.__file__).with_name("exiftool_start.py")
    command = [sys.executable, "-I", "-S", str(start), sys.executable, "-c"]
    refused = subprocess.run([*command, attempt], capture_output=True, text=True)
    assert "PermissionError" in refused.stderr
    allowed = subprocess.run([*command, "print(1)"], capture_output=True, text=True)
    assert allowed.stdout == "1\n", allowed.stderr


def test_missing_program():
    with pytest.raises(FileNotFoundError):
        ExifTool(lambda: ["missing-exiftool"]).run(["-ver"])
