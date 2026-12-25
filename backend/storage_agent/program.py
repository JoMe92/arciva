"""Asks the server for orders, checks each one, and carries it out.

All connections start here, so nothing has to be opened at home. The program never
follows the server to another address, starts no other program, and does not update
itself.
"""

from __future__ import annotations

import asyncio
import errno
import json
import logging
import random
import time
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx

from backend.app.services import signed_requests
from backend.app.task_groups import (
    cancellation_first,
    end_if_cancelled,
    problems_of,
)

from . import orders
from .incoming import Incoming
from .limits import Counter, read_json, write_json
from .login import HEADERS, Login, detail_of, program
from .orders import Order, Reader, WrongOrder
from .server_backups import ServerBackups
from .vault import Missing, NotThere, Other, Refused, Taken, Vault, checksum, put

logger = logging.getLogger("arciva.storage")
#: What was done with which photo, for somebody who has to put things right again.
journal = logging.getLogger("arciva.storage.journal")

PIECE_BYTES = 8 * 1024 * 1024
_MOST_PIECE = 4 * PIECE_BYTES
_MOST_ANSWER = 64 * 1024 * 1024
#: Longer than the server lets a request wait.
_TIMEOUT = httpx.Timeout(60, connect=10)
_LONGEST_PAUSE = 60.0
_LATER = 300.0
_LOOK_SECONDS = 5.0
_HOUR = 3600.0
#: One of them only reads, as somebody waits for that.
AT_ONCE = 4
_ATTEMPTS = 3
_AGREED_LESS = "agreed-less.json"


class _Refuses(Exception):
    """The server does not accept this storage, now or for good."""

    def __init__(self, state: str, detail: str) -> None:
        super().__init__(detail)
        self.state = state


class _Gone(Exception):
    """The order does not count any more."""


@dataclass(frozen=True)
class Status:
    #: connecting, connected, unconfirmed, outdated, unreachable, refused, clock,
    #: drive_gone, taken_over or full
    state: str = "connecting"
    problem: str | None = None
    server_version: str | None = None
    in_work: int = 0
    stored: int = 0
    refused: int = 0
    photos: int = 0
    must_agree: int = 0
    #: Photos in `arciva-incoming` that wait, and why the last one was not taken.
    incoming: int = 0
    incoming_problem: str | None = None
    last_contact: str | None = None
    warnings: list[str] = field(default_factory=list)


def agree_to_less(folder: Path) -> None:
    """The library really has far fewer photos now."""
    moment = datetime.now(timezone.utc).isoformat()
    write_json(folder / _AGREED_LESS, {"at": moment})


def _agreed_to_less(folder: Path) -> datetime | None:
    try:
        return datetime.fromisoformat(read_json(folder / _AGREED_LESS)["at"])
    except (KeyError, TypeError, ValueError):
        return None


class StorageProgram:
    def __init__(
        self,
        login: Login,
        folder: Path,
        *,
        on_status: Callable[[Status], None] = lambda _: None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._login = login
        self._key = login.key
        self._on_status = on_status
        self._transport = transport
        self.vault = Vault(Path(login.folder), login.folder_mark)
        self.counter = Counter(folder)
        self.backups = ServerBackups(self.vault, lambda: _agreed_to_less(folder))
        self._reader = Reader(login.identity, login.id)
        self._changing = asyncio.Lock()
        self._incoming = Incoming(self.vault)
        self._is_full = False
        self._works_on: set[str] = set()
        self._pause = 1.0
        self._counted = 0.0
        self.status = Status()

    def _tell(self, **changes: Any) -> None:
        status = replace(self.status, **changes)
        if status != self.status:
            self.status = status
            self._on_status(status)

    # --- the connection ---

    async def _request(
        self,
        client: httpx.AsyncClient,
        method: str,
        path: str,
        content: bytes = b"",
        *,
        most: int = _MOST_ANSWER,
        **query: int,
    ) -> bytes:
        """Raises httpx.HTTPError, `_Gone` or `_Refuses`."""
        path, search = f"/v1/storage{path}", urlencode(query)
        headers = signed_requests.sign(
            self._key, self._login.id, method, path, search, content
        )
        if method == "POST":
            headers["Content-Type"] = "application/json"
        url = f"{path}?{search}" if search else path
        with cancellation_first():
            async with client.stream(
                method, url, content=content or None, headers=headers
            ) as answer:
                data = bytearray()
                async for part in answer.aiter_bytes():
                    data += part
                    if len(data) > most:
                        raise _Refuses("refused", "The server sends too much.")
                if answer.status_code in (200, 201, 204):
                    return bytes(data)
                # `detail_of` reads it from there.
                complete = httpx.Response(answer.status_code, content=bytes(data))
                detail = detail_of(complete)
                if answer.status_code == 401:
                    clock = "X-Arciva-Time" in answer.headers
                    raise _Refuses("clock" if clock else "refused", detail)
                if answer.status_code == 403:
                    raise _Refuses("unconfirmed", detail)
                if answer.status_code == 409:
                    raise _Gone(detail)
                raise httpx.HTTPStatusError(
                    detail, request=answer.request, response=complete
                )

    async def _post(
        self, client: httpx.AsyncClient, path: str, body: dict[str, Any]
    ) -> dict[str, Any]:
        content = json.dumps(body).encode("utf-8")
        answer = json.loads(await self._request(client, "POST", path, content))
        if not isinstance(answer, dict):
            raise ValueError("The answer makes no sense.")
        return answer

    async def run(self) -> None:
        """Until it is cancelled."""
        while True:
            try:
                await self._connected()
            except NotThere as exc:
                logger.warning("the folder cannot be used: %s", exc.state)
                self._tell(state=exc.state, in_work=0)
                await self._say(exc.state)
            except _Refuses as exc:
                logger.warning("the server refuses: %s", exc)
                self._tell(state=exc.state, problem=str(exc), in_work=0)
            except (httpx.HTTPError, httpx.InvalidURL) as exc:
                logger.warning("the server does not answer: %s", type(exc).__name__)
                self._tell(state="unreachable", in_work=0)
            except _Gone as exc:
                self._tell(state="refused", problem=str(exc), in_work=0)
            except (ValueError, KeyError, TypeError) as exc:
                logger.warning("an answer makes no sense: %s", type(exc).__name__)
                self._tell(state="refused", problem="The server answers nonsense.")
            end_if_cancelled()
            await asyncio.sleep(self._pause * random.uniform(0.7, 1.3))
            self._pause = min(_LONGEST_PAUSE, self._pause * 2)

    def _client(self) -> httpx.AsyncClient:
        # Goes nowhere else, whatever the server answers.
        return httpx.AsyncClient(
            base_url=self._login.server,
            timeout=_TIMEOUT,
            transport=self._transport,
            follow_redirects=False,
            headers=HEADERS,
        )

    async def _say(self, state: str) -> None:
        """So that the settings of the server can tell why nothing happens."""
        try:
            async with self._client() as client:
                await self._hello(client, state)
        except Exception as exc:
            logger.info("the server was not told: %s", type(exc).__name__)

    async def _hello(self, client: httpx.AsyncClient, state: str) -> dict[str, Any]:
        body = {
            **program(),
            "folder_mark": self._login.folder_mark,
            "status": await asyncio.to_thread(self._for_server, state),
        }
        return await self._post(client, "/hello", body)

    def _for_server(self, state: str | None = None) -> dict[str, Any]:
        try:
            free, total = self.vault.space()
        except OSError:
            free = total = None
        # Told even if there is no order that needs space.
        full = free is not None and not self.counter.is_space(free)
        self._is_full = full
        must_agree = 0 if self.counter.may_put_aside() else self.counter.waiting
        return {
            "state": state or ("full" if full else "connected"),
            "free": free,
            "total": total,
            "limits": self.counter.for_server(),
            "must_agree": must_agree,
        }

    async def _connected(self) -> None:
        await asyncio.to_thread(self.vault.check)
        async with self._client() as client:
            welcome = await self._hello(client, "connected")
            self._tell(server_version=str(welcome["version"])[:40], problem=None)
            if not welcome["fits"]:
                self._tell(state="outdated")
                await asyncio.sleep(_LATER)
                return
            if not welcome["confirmed"]:
                self._tell(state="unconfirmed")
                await asyncio.sleep(_LOOK_SECONDS)
                return
            await self._look_after()
            self._tell(state="full" if self._is_full else "connected")
            try:
                async with asyncio.TaskGroup() as group:
                    group.create_task(self._ask(client, {orders.READ}))
                    group.create_task(self._ask(client, set(orders.KINDS)))
                    # A backup only once, as its parts have the same names.
                    others = set(orders.KINDS) - {orders.BACKUP}
                    for _ in range(AT_ONCE - 2):
                        group.create_task(self._ask(client, others))
                    group.create_task(self._look_after_forever())
                    group.create_task(self._take_incoming(client))
            except BaseExceptionGroup as found:
                raise _first(found) from found

    # --- without an order ---

    async def _look_after_forever(self) -> None:
        while True:
            await asyncio.sleep(_HOUR)
            await self._look_after()

    async def _look_after(self) -> None:
        def look() -> list[str]:
            self.vault.check()
            now = time.time()
            self.vault.purge()
            self.vault.forget_parts(now)
            if now - self._counted > 24 * _HOUR:
                self.counter.photos = sum(1 for _ in self.vault.photos())
                self._counted = now
                self._tell(photos=self.counter.photos)
            return self.backups.warnings(datetime.fromisoformat(self._login.since))

        warnings = await asyncio.to_thread(look)
        for warning in warnings:
            logger.warning("%s", warning)
        self._tell(warnings=warnings)

    def _one_more(self) -> None:
        # Only for the display. The limit for putting photos aside keeps the number of
        # the daily count, so new photos do not raise it at once.
        status = self.status
        self._tell(stored=status.stored + 1, photos=status.photos + 1)

    # --- photos that somebody has copied here ---

    async def _take_incoming(self, client: httpx.AsyncClient) -> None:
        """One after the other, as reading them needs the whole computer."""
        while True:
            waiting = await asyncio.to_thread(self._incoming.look)
            left = len(waiting)
            self._tell(incoming=left)
            for path in waiting:
                if await self._take_one(client, path):
                    left -= 1
                    self._tell(incoming=left)
            await asyncio.sleep(_LOOK_SECONDS)

    async def _take_one(self, client: httpx.AsyncClient, path: Path) -> bool:
        problem = None
        try:
            await self._import(client, path)
        except _Gone as exc:
            problem = str(exc)
        except (Refused, httpx.HTTPStatusError) as exc:
            problem = str(exc)
        except httpx.TransportError:
            # The other loops notice whether the server is gone for longer.
            await asyncio.sleep(_LOOK_SECONDS)
            return False
        except OSError as exc:
            await asyncio.to_thread(self.vault.check)
            problem = f"It cannot be read: {exc.strerror or type(exc).__name__}."
        if problem is None:
            self._incoming.done(path)
            self._tell(incoming_problem=None)
            return True
        logger.warning("incoming %r: %s", path.name, problem)
        self._incoming.postpone(path)
        self._tell(incoming_problem=f"{path.name}: {problem}"[:300])
        return False

    async def _ask_about(
        self, client: httpx.AsyncClient, photo: dict[str, Any], more: dict[str, Any]
    ) -> dict[str, Any]:
        given = await self._post(client, "/incoming", {**photo, **more})
        return self._reader.about_photo(
            given.get("answer"), given.get("signature"), photo["sha256"]
        )

    async def _import(self, client: httpx.AsyncClient, path: Path) -> None:
        photo = await asyncio.to_thread(self._incoming.describe, path)
        answer = await self._ask_about(client, photo, {})
        if answer["state"] == "new":
            reading = await asyncio.to_thread(self._incoming.read, path)
            if reading is None:
                raise Refused("It is not complete yet, or damaged.")
            for name, data in reading.pictures.items():
                await self._request(
                    client, "PUT", f"/incoming/{photo['sha256']}/{name}", data
                )
            answer = await self._ask_about(client, photo, {"reading": reading.facts})
        state, key = answer["state"], answer.get("key")
        size, sha256 = photo["size"], photo["sha256"]
        if state not in ("take", "known"):
            raise Refused(str(answer.get("reason") or "The server does not take it."))
        if state == "take" and not isinstance(key, str):
            raise Refused("The server does not say where it belongs.")
        async with self._changing:
            await asyncio.to_thread(self._incoming.is_same, path, photo)
            is_there = key is not None and await asyncio.to_thread(
                self.vault.has, key, size, sha256
            )
            if state == "take" and not is_there:
                await asyncio.to_thread(self._incoming.store, path, key)
                self._one_more()
                journal.info("took %r as %r", path.name, key)
            else:
                await asyncio.to_thread(self.vault.take_away, path, is_stored=is_there)
                journal.info("was known: %r", path.name)
        if state == "take":
            stored = {"key": key, "size": size, "sha256": sha256}
            # If nobody hears this, the server asks for the file later.
            heard = await self._post(client, "/incoming/stored", stored)
            if heard.get("problem"):
                logger.warning("the server says: %r", str(heard["problem"])[:300])

    # --- the orders ---

    def _accepts(self, kinds: set[str]) -> list[str]:
        """The server does not have to ask for what is refused anyway."""
        accepts = set(kinds)
        if not self.counter.may_read():
            accepts.discard(orders.READ)
        if not self.counter.may_put_aside():
            accepts.discard(orders.PUT_ASIDE)
        if self._is_full:
            accepts -= {orders.STORE, orders.BACKUP, orders.EXPORT}
        return sorted(accepts)

    async def _ask(self, client: httpx.AsyncClient, kinds: set[str]) -> None:
        failures = 0
        while True:
            asked = time.monotonic()
            await asyncio.to_thread(self.vault.check)
            status = await asyncio.to_thread(self._for_server)
            ask = {
                "accepts": self._accepts(kinds),
                "works_on": sorted(self._works_on),
                "status": status,
            }
            try:
                answer = await self._post(client, "/next", ask)
            except httpx.TransportError:
                failures += 1
                if failures == _ATTEMPTS:
                    raise
                await asyncio.sleep(failures * random.uniform(0.5, 1))
                continue
            failures = 0
            self._pause = 1.0
            self._tell(
                state=status["state"],
                must_agree=status["must_agree"],
                problem=None,
                last_contact=datetime.now(timezone.utc).isoformat(timespec="minutes"),
            )
            if answer.get("order") is None:
                if time.monotonic() - asked < 1:
                    # The server is about to end, for example.
                    await asyncio.sleep(1)
                continue
            try:
                order = self._reader.read(answer["order"], answer.get("signature"))
            except WrongOrder as exc:
                logger.error("refused an order: %s", exc)
                self._tell(refused=self.status.refused + 1, problem=str(exc))
                await asyncio.sleep(_LOOK_SECONDS)
                continue
            await self._do(client, order, kinds)

    async def _do(
        self, client: httpx.AsyncClient, order: Order, kinds: set[str]
    ) -> None:
        self._tell(in_work=self.status.in_work + 1)
        self._works_on.add(order.id)
        try:
            await self._do_and_say(client, order, kinds)
        finally:
            self._works_on.discard(order.id)
            self._tell(in_work=self.status.in_work - 1)

    async def _do_and_say(
        self, client: httpx.AsyncClient, order: Order, kinds: set[str]
    ) -> None:
        try:
            if order.kind not in kinds:
                raise Refused("Nobody has asked for such an order.")
            answer = await self._carry_out(client, order)
        except _Gone:
            logger.info("%s was given up by the server", order.kind)
            return
        except Taken as exc:
            answer = {"state": "taken", "reason": str(exc)}
        except Missing as exc:
            answer = {"state": "missing", "reason": str(exc)}
        except Other as exc:
            answer = {"state": "other", "reason": str(exc)}
        except Refused as exc:
            answer = {"state": "refused", "reason": str(exc)}
        except httpx.HTTPStatusError as exc:
            # Only this order. The server then tries another one first.
            code = exc.response.status_code
            answer = {"state": "refused", "reason": f"The server failed ({code})."}
        except OSError as exc:
            if exc.errno in (errno.ENOSPC, errno.EDQUOT):
                self._is_full = True
            # Is it the drive, or only this file?
            await asyncio.to_thread(self.vault.check)
            reason = f"The drive did not work: {exc.strerror or type(exc).__name__}."
            answer = {"state": "refused", "reason": reason}
        if answer["state"] != "done":
            # Not as it is: it could contain signs that change a terminal.
            logger.warning("%s %r: %s", order.kind, order.key, answer["reason"])
            self._tell(refused=self.status.refused + 1)
        for attempt in range(1, _ATTEMPTS + 1):
            try:
                heard = await self._post(client, f"/orders/{order.id}/done", answer)
                break
            except _Gone:
                # Heard before, or given up.
                return
            except httpx.TransportError:
                if attempt == _ATTEMPTS:
                    raise
                await asyncio.sleep(attempt)
        if heard.get("problem"):
            logger.warning("the server says: %r", str(heard["problem"])[:300])

    async def _carry_out(
        self, client: httpx.AsyncClient, order: Order
    ) -> dict[str, Any]:
        key = order.key
        if order.kind == orders.STORE:
            await self._store(client, order)
            journal.info("stored %r", key)
            return {"state": "done", "size": order.size, "sha256": order.sha256}
        if order.kind == orders.READ:
            await self._read(client, order)
            journal.info("sent %r", key)
        elif order.kind == orders.MOVE:
            async with self._changing:
                await asyncio.to_thread(
                    self.vault.move, key, order.target, order.size, order.sha256
                )
            journal.info("moved %r to %r", key, order.target)
        elif order.kind == orders.NOTE:
            part = await self._fetch(client, order, 0, key, order.size, order.sha256)
            async with self._changing:
                await asyncio.to_thread(self.vault.write_note, key, part)
            journal.info("wrote the .xmp of %r", key)
        elif order.kind == orders.PUT_ASIDE:
            async with self._changing:
                if not self.counter.may_put_aside():
                    self.counter.waiting = order.waiting
                    raise Refused(
                        "More than usual. Somebody at home has to agree first."
                    )
                key = await self._place_of(order)
                await asyncio.to_thread(
                    self.vault.put_aside, key, order.size, order.sha256
                )
                await asyncio.to_thread(self.counter.note_aside)
            journal.info("put aside %r", key)
        elif order.kind == orders.CHECK:
            path = await asyncio.to_thread(self.vault.find, key)
            size, found = path.stat().st_size, await asyncio.to_thread(checksum, path)
            return {"state": "done", "size": size, "sha256": found}
        elif order.kind == orders.EXPORT:
            await asyncio.to_thread(self.vault.export_place, key)
            part = await self._fetch(client, order, 0, key, order.size, order.sha256)
            async with self._changing:
                await asyncio.to_thread(self.vault.store_export, part, key)
            journal.info("stored the export %r", key)
        elif order.kind == orders.BACKUP:
            await self._back_up(client, order)
            journal.info("fetched the backup %r", order.name)
        return {"state": "done"}

    async def _place_of(self, order: Order) -> str:
        return await asyncio.to_thread(
            self.vault.find_moved, order.key, order.target, order.size, order.sha256
        )

    async def _need(self, size: int) -> None:
        free, _ = await asyncio.to_thread(self.vault.space)
        if not self.counter.is_space(free, size):
            raise Refused("There is too little free space at home.")

    async def _fetch(
        self,
        client: httpx.AsyncClient,
        order: Order,
        file: int,
        name: str,
        size: int,
        sha256: str,
    ) -> Path:
        """What was announced, checked. Goes on with what is there already."""
        await asyncio.to_thread(self.vault.check)
        part = await asyncio.to_thread(self.vault.part_for, name, sha256)
        offset = part.stat().st_size if part.exists() else 0
        if offset > size:
            part.unlink()
            offset = 0
        await self._need(size - offset)

        def add(data: bytes) -> None:
            with part.open("ab") as out:
                out.write(data)

        if not size:
            add(b"")
        failures = 0
        while offset < size:
            try:
                data = await self._request(
                    client,
                    "GET",
                    f"/orders/{order.id}/content",
                    most=_MOST_PIECE,
                    file=file,
                    offset=offset,
                )
            except httpx.TransportError:
                failures += 1
                if failures == _ATTEMPTS:
                    raise
                await asyncio.sleep(failures)
                continue
            if not data or offset + len(data) > size:
                part.unlink(missing_ok=True)
                raise Refused("The file has another size than announced.")
            await asyncio.to_thread(add, data)
            offset += len(data)
            failures = 0
        await asyncio.to_thread(self.vault.verify, part, size, sha256)
        return part

    async def _store(self, client: httpx.AsyncClient, order: Order) -> None:
        key, size, sha256 = order.key, order.size, order.sha256
        if await asyncio.to_thread(self.vault.has, key, size, sha256):
            return
        if not await asyncio.to_thread(self.vault.is_free, key):
            raise Taken("Another file has this name.")
        part = await self._fetch(client, order, 0, key, size, sha256)
        async with self._changing:
            await asyncio.to_thread(self.vault.store, part, key)
        self._one_more()

    async def _read(self, client: httpx.AsyncClient, order: Order) -> None:
        key = await self._place_of(order)
        path = await asyncio.to_thread(self.vault.find, key)
        size = path.stat().st_size
        if size != order.size:
            raise Refused("The file at home has another size.")
        if not self.counter.may_read(size):
            raise Refused("The limit for reading is reached for today.")
        await asyncio.to_thread(self.counter.note_read, size)

        def piece(offset: int) -> bytes:
            with path.open("rb") as file:
                file.seek(offset)
                return file.read(PIECE_BYTES)

        offset = failures = 0
        while offset < size:
            data = await asyncio.to_thread(piece, offset)
            if not data:
                raise Refused("The file has become shorter.")
            try:
                await self._request(
                    client,
                    "PUT",
                    f"/orders/{order.id}/content",
                    data,
                    offset=offset,
                )
            except httpx.TransportError:
                failures += 1
                if failures == _ATTEMPTS:
                    raise
                await asyncio.sleep(failures)
                continue
            offset += len(data)
            failures = 0

    async def _back_up(self, client: httpx.AsyncClient, order: Order) -> None:
        places = [
            await asyncio.to_thread(self.backups.place_of, order.name, file.path)
            for file in order.files
        ]
        missing = [
            (number, file, place)
            for number, (file, place) in enumerate(zip(order.files, places))
            if await asyncio.to_thread(
                self.backups.needs, place, file.size, file.sha256
            )
        ]
        await self._need(sum(file.size for _, file, _ in missing))
        for number, file, place in missing:
            part = await self._fetch(
                client, order, number, file.path, file.size, file.sha256
            )

            def move_there() -> None:
                place.parent.mkdir(parents=True, exist_ok=True)
                put(part, place)

            await asyncio.to_thread(move_there)
        await asyncio.to_thread(self.backups.finish, order.name)


def _first(group: BaseExceptionGroup) -> BaseException:
    """Several loops can fail at the same moment. A mistake of this program must not
    look like one of the network."""
    errors = problems_of(group)
    network = (httpx.HTTPError, _Gone)
    return next((e for e in errors if not isinstance(e, network)), errors[0])
