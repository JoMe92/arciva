"""Where galleries and what visitors say about them are kept.

There are two: `Store` on the gallery host, and the database of Arciva for galleries at
its own address. Pages, rules and answers are the same for both.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from fastapi import Request

from . import rules

ALREADY_SENT = "Your selection was sent already."
TOO_MANY_VISITORS = "This gallery has too many visitors."
TOO_MANY_COMMENTS = "No more comments fit into this gallery."


@dataclass(frozen=True)
class Visitor:
    id: int
    #: Empty for those of an earlier version, who did not have to say one.
    name: str
    sent_at: str | None


@dataclass(frozen=True)
class Shared:
    """A gallery that its link opens now."""

    id: str
    #: Title, texts and options, see `publish.Page`.
    page: dict[str, Any]
    password_hash: str | None
    ends_at: str | None
    #: False while photos are still added.
    complete: bool = True


class Place(Protocol):
    """Every method is one transaction. Those that write raise `HTTPException`."""

    signing_key: bytes

    def is_secure(self, request: Request) -> bool:
        """Whether the browser of the visitor speaks HTTPS."""

    def find(self, token: str) -> Shared | None:
        """None for a link that has ended, and for one that never was."""

    def visitor(self, gallery: Shared, secret: str | None) -> Visitor | None: ...

    def count_view(self, gallery: Shared) -> None: ...

    def version(self, gallery: Shared, number: int) -> int | None:
        """None if the photo is not in the gallery."""

    def photos(self, gallery: Shared, me: Visitor | None) -> list[dict[str, Any]]:
        """In their order, with the marks of this visitor. Others' are not told."""

    def comments(self, gallery: Shared) -> list[dict[str, Any]]: ...

    def file(self, gallery_id: str, number: int, version: int, size: str) -> Path: ...

    def rename(self, gallery: Shared, me: Visitor, name: str) -> None: ...

    def add_visitor(self, gallery: Shared, name: str, secret: str) -> None: ...

    def mark(
        self,
        gallery: Shared,
        me: Visitor,
        number: int,
        chosen: bool,
        stars: int,
        version: int,
    ) -> None: ...

    def choose(
        self, gallery: Shared, me: Visitor, numbers: list[int], chosen: bool
    ) -> None:
        """All or none of these photos. Their stars stay."""

    def send(self, gallery: Shared, me: Visitor, message: str) -> None: ...

    def add_comment(
        self, gallery: Shared, me: Visitor, said: rules.Comment, version: int | None
    ) -> dict[str, Any]: ...

    def take_back(self, gallery: Shared, me: Visitor, comment_id: int) -> bool: ...
