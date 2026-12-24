"""Messages between Arciva and the processes that read photos.

A message is a small JSON object and any number of bytes. It is no `pickle`: a process
that was taken over must not be able to run code in the one that asked.
"""

from __future__ import annotations

import json
import struct
from typing import Any, BinaryIO

_HEAD = struct.Struct(">IQ")
_MAX_INFO = 1024 * 1024
#: 210 megapixels with 16 bits per color are 1.3 GB, and RAW files are smaller.
MAX_DATA = 2 * 1024**3
#: Before a request that has an open file with it, and before one that has none.
WITH_FILE = b"f"
WITHOUT_FILE = b"n"


class BrokenMessage(EOFError):
    """The other process has ended, or does not keep to the rules."""


def send(target: BinaryIO, info: dict[str, Any], data: bytes = b"") -> None:
    text = json.dumps(info).encode()
    target.write(_HEAD.pack(len(text), len(data)) + text)
    if data:
        target.write(data)
    target.flush()


def receive(source: BinaryIO) -> tuple[dict[str, Any], bytes]:
    info_length, data_length = _HEAD.unpack(_exactly(source, _HEAD.size))
    if info_length > _MAX_INFO or data_length > MAX_DATA:
        raise BrokenMessage("the message is too long")
    try:
        info = json.loads(_exactly(source, info_length))
    except ValueError as exc:
        raise BrokenMessage("the message is no JSON") from exc
    if not isinstance(info, dict):
        raise BrokenMessage("the message is no object")
    return info, _exactly(source, data_length) if data_length else b""


def _exactly(source: BinaryIO, length: int) -> bytes:
    data = source.read(length)
    if data is None or len(data) != length:
        raise BrokenMessage("the message is not complete")
    return data
