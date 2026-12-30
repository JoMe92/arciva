"""Galleries on the internet, on a small server of their own (`backend/share`).

Arciva always calls, so nobody reaches the home from there. Nothing is noted in a queue:
what each gallery should look like follows from the database, and is compared with what
was sent last. The gallery host is not trusted. What it answers is input of a stranger.
"""

from __future__ import annotations

import asyncio
import hashlib
import ipaddress
import json
import logging
import secrets
import time
from collections import Counter
from collections.abc import AsyncIterator
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Any, NamedTuple
from urllib.parse import urlsplit
from uuid import UUID

import httpx
from pydantic import AwareDatetime, BaseModel, Field, ValidationError, model_validator
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from backend.share.rules import Shape

from .. import models
from ..db import SessionLocal
from ..storage import PosixStorage
from . import app_settings, galleries, sealed

logger = logging.getLogger("arciva.gallery_host")

_SETTING = "gallery_host"
KIND = "arciva-gallery-host"
#: For all galleries, when the gallery host is another one: it has its own count.
_ELSEWHERE = {"published": None, "feedback_number": 0, "feedback_checked_at": None}
#: What was changed at home is on its way after this at the latest.
_LOOK_EVERY = 30.0
_LONGEST_PAUSE = 10 * 60.0
#: A gallery host that nobody uses sleeps and costs nothing, so it is seldom asked.
_FETCH_EVERY = 30 * 60.0
#: While the owner looks at a gallery.
_FETCH_AT_MOST_EVERY = 10.0
_MAX_ANSWER_BYTES = 20 * 1000 * 1000
_TIMES = httpx.Timeout(30, read=120, write=120)


class HostProblem(Exception):
    """The text is for the user."""


class _Unexpected(HostProblem):
    def __init__(self, status: int) -> None:
        super().__init__(f"The gallery host did not accept it (status {status}).")
        self.status = status


class Space(BaseModel):
    """Empty where the gallery host does not say it, such as an older one."""

    total_bytes: Annotated[int, Field(ge=0)] | None = None
    free_bytes: Annotated[int, Field(ge=0)] | None = None
    #: How much visitors may load on one day, and have loaded today (UTC).
    day_bytes: Annotated[int, Field(ge=0)] | None = None
    sent_bytes: Annotated[int, Field(ge=0)] | None = None


class Connection(NamedTuple):
    address: str
    key: str
    #: Tells the galleries of this server from those of others on the same host.
    home: str


# Hosted IDs must stay distinct from local (negative) IDs, also in JavaScript.
_HostID = Annotated[int, Field(strict=True, gt=0, le=2**53 - 1)]
_PhotoNumber = Annotated[int, Field(strict=True, gt=0, le=100_000)]
_Cursor = Annotated[int, Field(strict=True, ge=0, le=2**31 - 1)]


class _Visitor(BaseModel):
    id: _HostID
    name: Annotated[str, Field(max_length=60)]
    sent_at: AwareDatetime | None = None
    message: Annotated[str, Field(max_length=2000)] = ""


class _Mark(BaseModel):
    visitor_id: _HostID
    number: _PhotoNumber
    version: _PhotoNumber | None = None
    chosen: bool = False
    stars: Annotated[int, Field(ge=0, le=5)] = 0


class _Comment(BaseModel):
    id: _HostID
    number: _PhotoNumber | None = None
    version: _PhotoNumber | None = None
    #: Empty: written by the owner of the gallery.
    visitor_id: _HostID | None = None
    text: Annotated[str, Field(max_length=2000)]
    shape: Shape | None = None
    created_at: AwareDatetime
    done: bool = False


class Feedback(BaseModel):
    feedback: _Cursor
    visitors: Annotated[list[_Visitor], Field(max_length=1000)] = []
    marks: Annotated[list[_Mark], Field(max_length=200_000)] = []
    comments: Annotated[list[_Comment], Field(max_length=10_000)] = []

    @model_validator(mode="after")
    def consistent(self) -> Feedback:
        visitors = {person.id for person in self.visitors}
        if (
            len(visitors) != len(self.visitors)
            or len({(m.visitor_id, m.number) for m in self.marks}) != len(self.marks)
            or len({c.id for c in self.comments}) != len(self.comments)
            or any(m.visitor_id not in visitors for m in self.marks)
            or any(
                c.visitor_id is not None and c.visitor_id not in visitors
                for c in self.comments
            )
            or any(c.number is None and (c.shape or c.version) for c in self.comments)
        ):
            raise ValueError("Ambiguous gallery feedback.")
        return self


class _Listed(BaseModel):
    id: UUID
    feedback: _Cursor
    views: Annotated[int, Field(ge=0, le=2**31 - 1)] = 0
    last_viewed_at: AwareDatetime | None = None


class _State:
    """Of this process. After a start, everything is compared again."""

    problem: str | None = None
    reached_at: datetime | None = None
    fetched = float("-inf")
    fetch_wanted = False
    failures = 0
    awake: asyncio.Event | None = None
    #: The gallery that is uploaded now, and how many of its photos have arrived.
    uploading: tuple[UUID, int] | None = None


state = _State()
#: Only one conversation at a time, so that an old state cannot overtake a new one.
_talking = asyncio.Lock()


def wake(fetch: bool = False) -> None:
    """Something has changed at home, or the owner wants to see the newest feedback."""
    state.fetch_wanted = state.fetch_wanted or fetch
    if state.awake:
        state.awake.set()


def uploaded(gallery: models.Gallery) -> int | None:
    """How many photos have arrived, if nobody can open the gallery yet."""
    if not gallery.on_host or gallery.published is not None or not state.uploading:
        return None
    gallery_id, count = state.uploading
    return count if gallery_id == gallery.id else None


def checked_address(text: str) -> str:
    """Only the name of a server, and only with encryption."""
    text = text.strip().rstrip("/")
    parts = urlsplit(text if "://" in text else f"https://{text}")
    host = parts.hostname or ""
    try:
        here = ipaddress.ip_address(host).is_loopback
    except ValueError:
        here = host == "localhost"
    if (
        not host
        or parts.path
        or parts.query
        or parts.username
        or not (parts.scheme == "https" or (parts.scheme == "http" and here))
    ):
        raise HostProblem("Enter an address such as https://my-gallery.fly.dev.")
    return f"{parts.scheme}://{parts.netloc}"


async def connection(db: AsyncSession) -> Connection | None:
    saved = await app_settings.get_app_setting(db, _SETTING)
    key = sealed.unseal(saved["key"]) if saved else None
    return Connection(saved["address"], key, saved["home"]) if key else None


async def address(db: AsyncSession) -> str | None:
    saved = await app_settings.get_app_setting(db, _SETTING)
    return saved["address"] if saved else None


async def connect(db: AsyncSession, address: str, key: str) -> None:
    """Keep the connection if the gallery host accepts the key."""
    await db.commit()
    async with _talking:
        await _connect(db, checked_address(address), key.strip())


async def _connect(db: AsyncSession, address: str, key: str) -> None:
    before = await app_settings.get_app_setting(db, _SETTING)
    # A second try must find the galleries that are there already.
    home = before["home"] if before else secrets.token_hex(16)
    await db.commit()
    host = Connection(address, key, home)
    async with _client(host) as client:
        health = await _json(client, "GET", "/health")
        if not isinstance(health, dict) or health.get("kind") != KIND:
            raise HostProblem("There is no gallery host at this address.")
        listed = await _list(client)
    await app_settings.set_app_setting(
        db, _SETTING, {"address": address, "key": sealed.seal(key), "home": home}
    )
    if before and before["address"] != address:
        # Another address can also point to the same host.
        await _move_feedback(db, {entry.id: entry.feedback for entry in listed})
    await db.commit()
    _reached()
    wake(fetch=True)


async def disconnect(db: AsyncSession, force: bool = False) -> None:
    """Take everything offline, and forget the gallery host.

    With `force` also if it does not answer, and then its galleries stay there.
    """
    await db.commit()
    async with _talking:
        await _disconnect(db, force)


async def _disconnect(db: AsyncSession, force: bool) -> None:
    host = await connection(db)
    known = set(
        await db.scalars(
            select(models.Gallery.id).where(models.Gallery.on_host.is_(True))
        )
    )
    await db.commit()
    try:
        if host:
            async with _client(host) as client:
                for listed in await _list(client):
                    if listed.id in known:
                        # Get the last changes before deleting the only online copy.
                        await _keep_feedback(client, listed.id, listed)
                    path = f"/v1/host/galleries/{listed.id.hex}"
                    await _json(client, "DELETE", path)
    except HostProblem:
        if not force:
            raise
    await db.execute(delete(models.AppSetting).where(models.AppSetting.key == _SETTING))
    await _move_feedback(db, {})
    await db.commit()
    state.problem = state.reached_at = None


async def _move_feedback(db: AsyncSession, remaining: dict[UUID, int]) -> None:
    """Keep retired visitors as earlier visits, separate from a new host's IDs."""
    gallery_table = models.Gallery
    rows = await db.execute(
        select(
            gallery_table.id,
            gallery_table.feedback_number,
            gallery_table.feedback,
            gallery_table.feedback_id_base,
        ).where(gallery_table.on_host.is_(True), gallery_table.feedback.is_not(None))
    )
    same_host: set[UUID] = set()
    for gallery in rows:
        number = gallery.feedback_number or 0
        if not gallery.feedback:
            continue
        if remaining.get(gallery.id, -1) >= number:
            same_host.add(gallery.id)
            continue
        try:
            old = Feedback.model_validate({"feedback": number, **gallery.feedback})
        except ValidationError as exc:
            raise HostProblem("The gallery host answers in another way.") from exc
        visitors = {
            person.id: models.GalleryVisitor(
                gallery_id=gallery.id,
                name=person.name,
                message=person.message,
                # No visitor can resume a retired session. NULL is for legacy claims.
                secret=secrets.token_hex(32),
                sent_at=person.sent_at,
            )
            for person in old.visitors
        }
        db.add_all(visitors.values())
        await db.flush()
        if old.marks:
            await db.execute(
                insert(models.GalleryMark),
                [
                    {**mark.model_dump(), "visitor_id": visitors[mark.visitor_id].id}
                    for mark in old.marks
                ],
            )
        if old.comments:
            await db.execute(
                insert(models.GalleryComment),
                [
                    {
                        **comment.model_dump(exclude={"id"}),
                        "gallery_id": gallery.id,
                        "visitor_id": (
                            visitors[comment.visitor_id].id
                            if comment.visitor_id
                            else None
                        ),
                    }
                    for comment in old.comments
                ],
            )
        await db.execute(
            update(models.Gallery)
            .where(models.Gallery.id == gallery.id)
            .values(
                feedback=None,
                feedback_id_base=max(
                    [gallery.feedback_id_base]
                    + [v.id for v in old.visitors]
                    + [c.id for c in old.comments]
                ),
                feedback_revision=func.coalesce(models.Gallery.feedback_revision, 0)
                + 1,
            )
        )
    await db.execute(
        update(models.Gallery)
        .where(models.Gallery.on_host.is_(True), models.Gallery.id.not_in(same_host))
        .values(**_ELSEWHERE)
    )


def _client(host: Connection) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        base_url=host.address,
        headers={"Authorization": f"Bearer {host.key}", "Arciva-Home": host.home},
        timeout=_TIMES,
        follow_redirects=False,
        transport=transport,
    )


#: Tests put the gallery host itself here.
transport: httpx.AsyncBaseTransport | None = None


async def _json(client: httpx.AsyncClient, method: str, path: str, **options) -> Any:
    try:
        async with client.stream(method, path, **options) as response:
            content = bytearray()
            async for chunk in response.aiter_bytes():
                content += chunk
                if len(content) > _MAX_ANSWER_BYTES:
                    raise HostProblem("The gallery host answers too much.")
    except httpx.HTTPError as exc:
        logger.info("gallery host: %s %s: %s", method, path, type(exc).__name__)
        raise HostProblem("The gallery host cannot be reached.") from exc
    if response.status_code == 401:
        raise HostProblem("The gallery host does not accept the key.")
    if response.status_code == 507:
        raise HostProblem("The gallery host is full. Delete galleries, or enlarge it.")
    if not response.is_success:
        logger.warning(
            "gallery host: %s %s: status %s", method, path, response.status_code
        )
        raise _Unexpected(response.status_code)
    if not content:
        return None
    try:
        return json.loads(content)
    except ValueError as exc:
        raise HostProblem("There is no gallery host at this address.") from exc


async def _list(client: httpx.AsyncClient) -> list[_Listed]:
    answer = await _json(client, "GET", "/v1/host/galleries")
    if not isinstance(answer, list):
        raise HostProblem("The gallery host answers in another way.")
    try:
        listed = [_Listed.model_validate(entry) for entry in answer]
        if len({entry.id for entry in listed}) != len(listed):
            raise HostProblem("The gallery host answers in another way.")
        return listed
    except (ValidationError, TypeError) as exc:
        raise HostProblem("The gallery host answers in another way.") from exc


async def _connected(db: AsyncSession) -> Connection:
    host = await connection(db)
    # Nothing in the database waits for the network.
    await db.commit()
    if host is None:
        raise HostProblem("Arciva is not connected to a gallery host.")
    return host


async def space(db: AsyncSession) -> Space:
    async with _client(await _connected(db)) as client:
        try:
            answer = await _json(client, "GET", "/v1/host/space")
        except _Unexpected as exc:
            if exc.status == 404:  # Up to 0.54.0
                return Space()
            raise
    try:
        return Space.model_validate(answer)
    except ValidationError as exc:
        raise HostProblem("The gallery host answers in another way.") from exc


async def limit_day(db: AsyncSession, gb_a_day: int) -> None:
    async with _client(await _connected(db)) as client:
        try:
            await _json(client, "PUT", "/v1/host/limit", json={"gb_a_day": gb_a_day})
        except _Unexpected as exc:
            if exc.status == 404:
                raise HostProblem(
                    "The gallery host is too old for this. Update it first."
                ) from exc
            raise


def _reached() -> None:
    state.problem, state.failures = None, 0
    state.reached_at = datetime.now(timezone.utc)


def utc(value: datetime | None) -> datetime | None:
    # SQLite keeps no time zone.
    return value.replace(tzinfo=timezone.utc) if value and not value.tzinfo else value


def has_ended(gallery: models.Gallery) -> bool:
    end = utc(gallery.expires_at)
    return end is not None and end <= datetime.now(timezone.utc)


async def _description(
    db: AsyncSession, gallery: models.Gallery
) -> dict[str, Any] | None:
    """What visitors should see. None if they should not see the gallery at all."""
    owner_is_there = await db.scalar(
        select(models.User.id).where(
            models.User.id == gallery.user_id,
            models.User.locked_at.is_(None),
            models.User.deleted_at.is_(None),
        )
    )
    if not owner_is_there or has_ended(gallery):
        return None
    photos = await galleries.visible_photos(db, gallery)
    end = utc(gallery.expires_at)
    return {
        "token": gallery.token,
        "password_hash": gallery.password_hash,
        "ends_at": end.isoformat() if end else None,
        "page": galleries.page_of(gallery, photos),
        "photos": [
            {
                "number": number,
                "version": photo.get("version", 1),
                "width": photo["width"],
                "height": photo["height"],
                "files": photo["files"],
            }
            for number, photo in photos.items()
            # Copies of an early version have no checksums until they are updated.
            if "files" in photo
        ],
    }


def digest_of(description: dict[str, Any] | None) -> str | None:
    if description is None:
        return None
    text = json.dumps(description, sort_keys=True)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


async def _pieces(path: Path) -> AsyncIterator[bytes]:
    with await asyncio.to_thread(path.open, "rb") as file:
        while piece := await asyncio.to_thread(file.read, 256 * 1024):
            yield piece


async def _publish(
    client: httpx.AsyncClient, gallery_id: UUID, description: dict[str, Any]
) -> None:
    storage = PosixStorage.from_env()
    path = f"/v1/host/galleries/{gallery_id.hex}"
    answer = await _json(client, "PUT", path, json=description)
    files = {photo["number"]: photo["files"] for photo in description["photos"]}
    versions = {photo["number"]: photo["version"] for photo in description["photos"]}
    waiting = Counter(missing["number"] for missing in answer["missing"])
    for missing in answer["missing"]:
        number, size = missing["number"], missing["size"]
        state.uploading = gallery_id, len(files) - len(waiting)
        # Only what was offered. The host cannot ask for other files.
        if size not in files.get(number, {}):
            raise HostProblem("The gallery host answers in another way.")
        source = galleries.file(storage, gallery_id, number, size)
        try:
            length = source.stat().st_size
        except OSError as exc:
            raise HostProblem("A copy is missing. Update the photos.") from exc
        await _json(
            client,
            "PUT",
            f"{path}/files/{number}/{versions[number]}/{size}",
            content=_pieces(source),
            headers={
                "Content-Length": str(length),
                "Content-Sha256": files[number][size],
            },
        )
        waiting[number] -= 1
        if not waiting[number]:
            del waiting[number]
    if answer["missing"]:
        answer = await _json(client, "PUT", path, json=description)
        if answer["missing"]:
            raise HostProblem("The gallery host lost some of the photos. Trying again.")


async def _keep_feedback(
    client: httpx.AsyncClient,
    gallery_id: UUID,
    listed: _Listed | None = None,
    *,
    after_order: bool = False,
) -> None:
    """Only store a complete snapshot, at least as recent as the one advertised."""
    answer = await _json(client, "GET", f"/v1/host/galleries/{gallery_id.hex}/feedback")
    try:
        feedback = Feedback.model_validate(answer)
    except ValidationError as exc:
        raise HostProblem("The gallery host answers in another way.") from exc
    if not {"visitors", "marks", "comments"} <= feedback.model_fields_set:
        raise HostProblem("The gallery host answers in another way.")
    fresh = feedback.model_dump(mode="json", exclude={"feedback"})
    async with SessionLocal() as db:
        gallery = await db.get(models.Gallery, gallery_id)
        if gallery is None or not gallery.on_host:
            raise HostProblem("This gallery is no longer online.")
        for item in (*feedback.marks, *feedback.comments):
            number = item.number
            if number is not None and (
                number > len(gallery.photos)
                or (item.version or 1) > gallery.photos[number - 1].get("version", 1)
            ):
                raise HostProblem("The gallery host refers to an unknown photo.")
        # Positive IDs are the owner's keys in saved filters and open dialogs.
        # A fresh host can start again at 1. Never silently retarget an old key.
        if base := gallery.feedback_id_base:
            for rows in fresh.values():
                for row in rows:
                    for key in ("id", "visitor_id"):
                        if row.get(key) is not None:
                            row[key] += base
                            if row[key] > 2**53 - 1:
                                raise HostProblem(
                                    "The gallery host answers in another way."
                                )
        old = gallery.feedback or {}
        previous = gallery.feedback_number or 0
        if feedback.feedback < max(previous, listed.feedback if listed else 0):
            raise HostProblem("The gallery host returned older feedback.")
        # Older hosts have no version on marks. An upgrade is not a new rating.
        if old and any("version" not in m for m in old["marks"]):
            old = {**old, "marks": [{"version": None, **m} for m in old["marks"]]}
        empty = not any(fresh.values())
        if old and previous == feedback.feedback and fresh != old:
            # Older hosts do not count owner edits. None of those edits can
            # change a visitor's marks or remove a visitor.
            owner_edit = (
                after_order
                and old["marks"] == fresh["marks"]
                and {v["id"] for v in old["visitors"]}
                <= {v["id"] for v in fresh["visitors"]}
            )
            if not owner_edit and (previous or not empty):
                raise HostProblem("The gallery host returned conflicting feedback.")
        values: dict[str, Any] = {"feedback_checked_at": datetime.now(timezone.utc)}
        if feedback.feedback != previous or (fresh != old and not empty):
            values.update(
                feedback=fresh,
                feedback_number=feedback.feedback,
                feedback_revision=func.coalesce(models.Gallery.feedback_revision, 0)
                + 1,
            )
            if _of_visitors(fresh) - _of_visitors(old):
                values["feedback_new"] = True
        updated = await db.execute(
            update(models.Gallery)
            .where(
                models.Gallery.id == gallery_id,
                models.Gallery.on_host.is_(True),
                models.Gallery.feedback_number == gallery.feedback_number,
                models.Gallery.feedback_id_base == gallery.feedback_id_base,
            )
            .values(**values)
        )
        if not updated.rowcount:
            raise HostProblem("The feedback changed during the request. Try again.")
        await db.commit()


def _of_visitors(feedback: dict[str, Any]) -> set[tuple[str, int, str]]:
    """Selections that were sent, visitor comments and non-zero ratings."""
    return (
        {
            ("sent", visitor["id"], visitor["sent_at"])
            for visitor in feedback.get("visitors", [])
            if visitor["sent_at"]
        }
        | {
            ("comment", comment["id"], comment["created_at"])
            for comment in feedback.get("comments", [])
            if comment["visitor_id"] is not None
        }
        | {
            ("stars", mark["visitor_id"], f"{mark['number']}:{mark['stars']}")
            for mark in feedback.get("marks", [])
            if mark["stars"]
        }
    )


async def synchronize(fetch: bool = False) -> None:
    """Bring the gallery host to the state of the database, and fetch feedback."""
    async with _talking:
        await _synchronize(fetch)


async def _synchronize(fetch: bool) -> None:
    async with SessionLocal() as db:
        host = await connection(db)
        if host is None:
            return
        rows = await db.scalars(
            select(models.Gallery).where(models.Gallery.on_host.is_(True))
        )
        known: set[UUID] = set()
        due: list[tuple[UUID, dict[str, Any] | None]] = []
        for gallery in rows.all():
            known.add(gallery.id)
            # A new gallery is only shown as a whole.
            if galleries.status(gallery) != "ready":
                continue
            description = await _description(db, gallery)
            if digest_of(description) != gallery.published:
                due.append((gallery.id, description))
    if not (due or fetch):
        return
    async with _client(host) as client:
        there = {listed.id: listed for listed in await _list(client)}
        # Deleted at home while the gallery host could not be reached.
        for gallery_id in there.keys() - known:
            await _json(client, "DELETE", f"/v1/host/galleries/{gallery_id.hex}")
        failed = None
        for gallery_id, listed in there.items():
            if gallery_id in known and await _note_views(gallery_id, listed):
                try:
                    await _keep_feedback(client, gallery_id, listed)
                except HostProblem as exc:
                    # An invalid snapshot must not block other galleries.
                    failed = exc
        for gallery_id, description in due:
            problem = None
            try:
                if description is None:
                    path = f"/v1/host/galleries/{gallery_id.hex}"
                    await _json(client, "DELETE", path)
                else:
                    await _publish(client, gallery_id, description)
            except HostProblem as exc:
                problem = str(exc)
            finally:
                state.uploading = None
            async with SessionLocal() as db:
                values: dict[str, Any] = {"publish_problem": problem}
                if problem is None:
                    values["published"] = digest_of(description)
                await db.execute(
                    update(models.Gallery)
                    .where(models.Gallery.id == gallery_id)
                    .values(**values)
                )
                await db.commit()
            if problem:
                raise HostProblem(problem)
        if failed:
            raise failed
        _reached()


async def _note_views(gallery_id: UUID, listed: _Listed) -> bool:
    """Return whether a full download is needed before confirming freshness."""
    async with SessionLocal() as db:
        number = await db.scalar(
            select(models.Gallery.feedback_number).where(
                models.Gallery.id == gallery_id
            )
        )
        changed = (number or 0) != listed.feedback
        values = {"views": listed.views, "last_viewed_at": listed.last_viewed_at}
        if not changed:
            values["feedback_checked_at"] = datetime.now(timezone.utc)
        await db.execute(
            update(models.Gallery)
            .where(
                models.Gallery.id == gallery_id,
                models.Gallery.feedback_number == number,
            )
            .values(**values)
        )
        await db.commit()
        return changed


async def refresh_feedback(gallery_id: UUID) -> None:
    """Wait for a fresh read of just this gallery, including a bounded lock wait."""
    try:
        async with asyncio.timeout(20), _talking:
            async with SessionLocal() as db:
                host = await _connected(db)
            async with _client(host) as client:
                await _keep_feedback(client, gallery_id)
                _reached()
    except TimeoutError as exc:
        raise HostProblem("The gallery host cannot be reached.") from exc


async def order(
    gallery_id: UUID,
    method: str,
    path: str,
    *,
    feedback_id: int | None = None,
    **options: Any,
) -> None:
    """Something the owner does with the feedback, and its result."""
    async with _talking:
        async with SessionLocal() as db:
            if feedback_id is not None:
                # Translate only after acquiring the same lock as host replacement.
                start = await db.scalar(
                    select(models.Gallery.feedback_id_base).where(
                        models.Gallery.id == gallery_id,
                        models.Gallery.on_host.is_(True),
                    )
                )
                if start is None or feedback_id <= start:
                    raise HostProblem(
                        "The feedback changed during the request. Try again."
                    )
                path = path.format(id=feedback_id - start)
            host = await _connected(db)
        base = f"/v1/host/galleries/{gallery_id.hex}"
        async with _client(host) as client:
            await _json(client, method, f"{base}/{path}", **options)
            await _keep_feedback(client, gallery_id, after_order=True)
            _reached()


async def look_after_forever() -> None:
    """Runs in the process that answers requests."""
    state.awake = asyncio.Event()
    while True:
        state.awake.clear()
        since = time.monotonic() - state.fetched
        fetch = since > _FETCH_EVERY or (
            state.fetch_wanted and since > _FETCH_AT_MOST_EVERY
        )
        try:
            await synchronize(fetch)
            if fetch:
                state.fetched, state.fetch_wanted = time.monotonic(), False
            state.failures = 0
        except HostProblem as exc:
            state.problem = str(exc)
            state.failures += 1
        except Exception:
            state.failures += 1
            logger.exception("gallery host: next attempt follows")
        pause = min(_LOOK_EVERY * 2 ** min(state.failures, 10), _LONGEST_PAUSE)
        if state.fetch_wanted and not state.failures:
            pause = _FETCH_AT_MOST_EVERY
        try:
            await asyncio.wait_for(state.awake.wait(), pause)
        except TimeoutError:
            pass
