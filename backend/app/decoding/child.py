"""The process that reads photos: `python -m backend.app.decoding.child raw 210000000`.

It loads what it needs, locks itself in, and then answers one request after the other
until the one that started it closes the connection.
"""

from __future__ import annotations

import io
import os
import socket
import sys
from collections.abc import Iterator
from typing import Any, BinaryIO, Callable

from . import protocol, sandbox

Answer = tuple[dict[str, Any], bytes]
#: Long answers come in parts.
Operation = Callable[[BinaryIO, dict[str, Any]], "Answer | Iterator[Answer]"]

_turns: "_Turns | None" = None


class _Turns:
    """Asks the other side before work that takes all cores and much memory.

    Two processes can read RAW files at the same time, but only one develops.
    """

    def __init__(self, source: BinaryIO, target: BinaryIO) -> None:
        self._source, self._target = source, target

    def __enter__(self) -> None:
        protocol.send(self._target, {"turn": True})
        protocol.receive(self._source)

    def __exit__(self, *_: object) -> None:
        """It ends with the answer."""


def _raw(most_pixels: int) -> dict[str, Operation]:
    from ..adapters import raw_py

    raw_py.most_pixels = most_pixels
    if _turns:
        raw_py.developing = _turns
    adapter = raw_py.RawPyAdapter()

    def read(file: BinaryIO, _: dict[str, Any]) -> Answer:
        found = adapter.read(file)
        thumbnail = found.thumbnail
        info = {
            name: getattr(found, name)
            for name in (
                "width",
                "height",
                "raw_width",
                "raw_height",
                "flip",
                "color_description",
                "photo_size",
            )
        }
        if thumbnail is None:
            return info, b""
        info["thumbnail"] = [thumbnail.format, thumbnail.width, thumbnail.height]
        return info, thumbnail.data

    def develop(file: BinaryIO, options: dict[str, Any]) -> Answer:
        return {}, adapter.develop(file, options["deep"], options["profile"])

    def white_balance(file: BinaryIO, _: dict[str, Any]) -> Answer:
        return {"balance": adapter.white_balance(file)}, b""

    def small(file: BinaryIO, options: dict[str, Any]) -> Answer:
        photo = adapter.small(file, options["long_edge"])
        pixels = photo.linear.pixels()
        info = {
            "size": photo.linear.size,
            "colors_known": photo.colors_known,
            "pixels": len(pixels),
            "light": photo.light,
        }
        return info, pixels + (photo.reference or b"")

    def chart(file: BinaryIO, options: dict[str, Any]) -> Answer:
        found, light = adapter.chart(file, options["wanted"])
        return {"light": light}, found.encode()

    return {
        "read": read,
        "develop": develop,
        "white_balance": white_balance,
        "small": small,
        "chart": chart,
    }


def _pictures(most_pixels: int) -> dict[str, Operation]:
    from . import pictures

    pictures.prepare(most_pixels)
    return {
        "convert": lambda file, options: (
            {},
            pictures.convert(file, options["format"], most_pixels),
        ),
        "example": lambda file, options: (
            {},
            pictures.example(file, options["size"], most_pixels),
        ),
    }


def _films(most_pixels: int) -> dict[str, Operation]:
    import importlib
    import pkgutil

    import av

    from . import films

    # It loads them one by one, when a video has something for them.
    for module in pkgutil.walk_packages(av.__path__, "av."):
        if module.name != "av.__main__":
            importlib.import_module(module.name)
    return {
        "picture": lambda file, _: ({}, films.picture(file, most_pixels)),
        "clip": lambda file, options: films.clip(
            file,
            start=options["start"],
            seconds=options["seconds"],
            rate=options["rate"],
            place=options["place"],
            fill=options["fill"],
            most_pixels=most_pixels,
        ),
        "sound": lambda file, options: films.sound(
            file, start=options["start"], seconds=options["seconds"]
        ),
        "about_sound": lambda file, _: (films.about_sound(file), b""),
    }


_KINDS = {
    "raw": _raw,
    "pictures": _pictures,
    "films": _films,
    # Of their own, because a film takes minutes and new videos must not wait for it.
    "clips": _films,
    "sounds": _films,
}


def _load_the_rest() -> None:
    """Modules and tables that Python would only look for later, when it no longer can
    open files."""
    import encodings.idna  # noqa: F401
    import encodings.latin_1  # noqa: F401
    import encodings.utf_16  # noqa: F401
    import traceback  # noqa: F401

    from PIL import Image, ImageCms, ImageOps  # noqa: F401

    Image.init()
    photo = Image.new("RGB", (64, 64), "gray")
    photo.getexif()[274] = 6
    for name in ("JPEG", "TIFF", "PPM", "PNG"):
        buffer = io.BytesIO()
        photo.save(buffer, name)
        buffer.seek(0)
        with Image.open(buffer) as image:
            ImageOps.exif_transpose(image).load()


def _connect() -> tuple[BinaryIO, BinaryIO, Callable[[], BinaryIO | None]]:
    """Where requests come from, where answers go, and how to get the open file."""
    if sys.platform == "win32":
        import msvcrt

        for number in (0, 1):
            msvcrt.setmode(number, os.O_BINARY)
        # What a library prints must not get between the answers.
        source, target = os.fdopen(os.dup(0), "rb"), os.fdopen(os.dup(1), "wb")
        _silence(0, 1)

        def no_file() -> BinaryIO | None:
            source.read(1)
            return None

        return source, target, no_file

    connection = socket.socket(fileno=os.dup(0))
    _silence(0, 1)
    source, target = connection.makefile("rb"), connection.makefile("wb")

    def open_file() -> BinaryIO | None:
        mark, files, _, _ = socket.recv_fds(connection, 1, 1)
        if not mark:
            raise protocol.BrokenMessage("no more photos")
        return os.fdopen(files[0], "rb") if mark == protocol.WITH_FILE else None

    return source, target, open_file


def _handed_over(request: dict[str, Any]) -> BinaryIO | None:
    """Windows opens the file in this process and sends its number."""
    if sys.platform != "win32" or "handle" not in request:
        return None
    import msvcrt

    number = msvcrt.open_osfhandle(request["handle"], os.O_RDONLY | os.O_BINARY)
    return os.fdopen(number, "rb")


def _silence(*numbers: int) -> None:
    if sys.platform == "win32":
        # The container cannot open it, but starts with it as its output for errors.
        for number in numbers:
            if number != 2:
                os.dup2(2, number)
        return
    nothing = os.open(os.devnull, os.O_RDWR)
    for number in numbers:
        os.dup2(nothing, number)
    os.close(nothing)


def _answer(
    operations: dict[str, Operation],
    request: dict[str, Any],
    file: BinaryIO,
    target: BinaryIO,
) -> Answer:
    try:
        answer = operations[request["operation"]](file, request)
        if isinstance(answer, tuple):
            return answer
        for info, data in answer:
            protocol.send(target, {**info, "more": True}, data)
        return {}, b""
    except protocol.BrokenMessage:
        raise
    # Nobody listens any more, or else the next message fails as well.
    except BrokenPipeError:
        return {}, b""
    # Damaged files raise nearly anything.
    except Exception as exc:
        return {"error": type(exc).__name__, "text": str(exc)[:500]}, b""


def main(arguments: list[str]) -> int:
    global _turns

    kind, most_pixels, *options = arguments
    source, target, next_file = _connect()
    try:
        import arciva_imaging

        arciva_imaging.limit_pixels(int(most_pixels))
        if "background" in options:
            arciva_imaging.work_in_background()
        _turns = _Turns(source, target)
        _load_the_rest()
        operations = _KINDS[kind](int(most_pixels))
        # From here on, all errors are part of an answer.
        _silence(2)
        active = sandbox.enter()
    except Exception as exc:
        protocol.send(target, {"error": type(exc).__name__, "text": str(exc)})
        return 1
    protocol.send(target, {"ready": active})
    while True:
        try:
            opened = next_file()
            request, data = protocol.receive(source)
        except (protocol.BrokenMessage, OSError):
            return 0
        if opened is None:
            opened = _handed_over(request) or io.BytesIO(data)
        with opened as file:
            info, result = _answer(operations, request, file, target)
        try:
            protocol.send(target, info, result)
        except OSError:
            return 0
        del data, result


if __name__ == "__main__":
    # Not `sys.exit`: what the libraries do at the end needs more than is allowed.
    os._exit(main(sys.argv[1:]))
