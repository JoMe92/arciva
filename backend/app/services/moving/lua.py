"""Reads the tables in which Lightroom stores its settings. Nothing is executed."""

from __future__ import annotations

import re
from typing import Any

_TOKEN = re.compile(
    r"""\s*(?:
    (?P<number>-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)
    |(?P<name>[A-Za-z_]\w*)
    |"(?P<text>(?:[^"\\]|\\.)*)"
    |(?P<sign>[{}\[\]=,;])
    )""",
    re.VERBOSE | re.DOTALL,
)
_ESCAPE = re.compile(r"\\(\d{1,3}|.)", re.DOTALL)
_ESCAPES = {"n": "\n", "t": "\t", "r": "\r"}
_WORDS = {"true": True, "false": False, "nil": None}
_MAX_DEPTH = 20


class LuaError(ValueError):
    """The text is no table."""


def _unescape(match: re.Match[str]) -> str:
    code = match.group(1)
    return chr(int(code) % 256) if code.isdigit() else _ESCAPES.get(code, code)


class _Reader:
    def __init__(self, text: str) -> None:
        self._text = text
        self._position = 0
        self.kind = self.value = ""
        self.advance()

    def advance(self) -> None:
        match = _TOKEN.match(self._text, self._position)
        if not match:
            if self._text[self._position :].strip():
                raise LuaError("unknown sign")
            self.kind = self.value = ""
            return
        self._position = match.end()
        self.kind = match.lastgroup or ""
        self.value = match.group(self.kind)

    def take(self, sign: str) -> None:
        if self.kind != "sign" or self.value != sign:
            raise LuaError(f"{sign} expected")
        self.advance()

    def read(self, depth: int = 0) -> Any:
        kind, value = self.kind, self.value
        if kind == "sign" and value == "{":
            return self._table(depth + 1)
        self.advance()
        if kind == "number":
            return float(value)
        if kind == "text":
            return _ESCAPE.sub(_unescape, value) if "\\" in value else value
        if kind == "name" and value in _WORDS:
            return _WORDS[value]
        raise LuaError("value expected")

    def _table(self, depth: int) -> dict[str, Any] | list[Any]:
        if depth > _MAX_DEPTH:
            raise LuaError("too many tables in each other")
        self.take("{")
        named: dict[str, Any] = {}
        plain: list[Any] = []
        while not (self.kind == "sign" and self.value == "}"):
            if self.kind == "name" and self.value not in _WORDS:
                key = self.value
                self.advance()
                self.take("=")
                named[key] = self.read(depth)
            elif self.kind == "sign" and self.value == "[":
                self.advance()
                key = str(self.read(depth))
                self.take("]")
                self.take("=")
                named[key] = self.read(depth)
            else:
                plain.append(self.read(depth))
            if self.kind == "sign" and self.value in ",;":
                self.advance()
        self.advance()
        return named or plain


def read_table(text: str) -> dict[str, Any]:
    """The table in a text like ``s = { Exposure2012 = 0.5 }``."""
    reader = _Reader(text)
    if reader.kind == "name":
        reader.advance()
        reader.take("=")
    table = reader.read()
    if table == []:
        return {}
    if not isinstance(table, dict):
        raise LuaError("table expected")
    return table
