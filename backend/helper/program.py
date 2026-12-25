"""Asks the server for work, does it, and sends the results back.

All connections start here. So nothing has to be opened on this computer, and its
address may change.
"""

from __future__ import annotations

import asyncio
import logging
import random
import shutil
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

import httpx

from backend.app.decoding import pool
from backend.app.services import helpers
from backend.app.services.model_files import ModelUnavailable
from backend.app.task_groups import (
    cancellation_first,
    end_if_cancelled,
    problems_of,
)
from backend.storage_agent.vault import Refused, Vault, checksum

from . import tasks
from .awake import Awake
from .graphics import Graphics
from .hardware import hardware_address
from .login import HEADERS, Login, identity_of, program

logger = logging.getLogger("arciva.helper")

#: Longer than the server lets a request wait.
_TIMEOUT = httpx.Timeout(60, connect=10)
_LONGEST_PAUSE = 60.0
#: Without a version that fits, or without the models.
_LATER = 300.0
_REST_AFTER = 60.0
_SOON = 1.0
_ATTEMPTS = 3
_LOOK_SECONDS = 2.0
_PART = 1024 * 1024


class Removed(Exception):
    """The server does not know this computer any more."""


class _Lost(Exception):
    """Somebody else has the work now."""


@dataclass(frozen=True)
class Status:
    """For the window of this computer, see `backend/desktop/helping.py`."""

    #: connecting, ready, working, paused, resting, outdated, unreachable, foreign,
    #: removed, paused_here or off_hours
    state: str = "connecting"
    in_work: int = 0
    done: int = 0
    failed: int = 0
    server_version: str | None = None
    problem: str | None = None
    #: untried, used or unusable. None without the wish to use the card.
    graphics: str | None = None
    graphics_note: str | None = None


@dataclass
class _Running:
    """What belongs to one connection."""

    client: httpx.AsyncClient
    renew_seconds: float
    refused: dict[str, str] = field(default_factory=dict)
    #: Kinds that cannot be done at the moment, and when to ask again.
    later: dict[str, float] = field(default_factory=dict)


def _most_important(group: BaseExceptionGroup) -> BaseException:
    """Several requests can fail at the same moment."""
    errors = problems_of(group)
    for error in errors:
        if isinstance(error, Removed):
            return error
    # A mistake in this program must not look like a problem of the network.
    others = [error for error in errors if not isinstance(error, httpx.HTTPError)]
    return (others or errors)[0]


class HelperProgram:
    def __init__(
        self,
        login: Login,
        folder: Path,
        *,
        on_status: Callable[[Status], None] = lambda _: None,
        transport: httpx.AsyncBaseTransport | None = None,
        work: dict[str, tasks.Work] | None = None,
        graphics: Graphics | None = None,
        reason_to_wait: Callable[[], str | None] = lambda: None,
        originals: Path | None = None,
    ) -> None:
        self._login = login
        self._folder = folder / "work"
        self._on_status = on_status
        self._transport = transport
        self._work = tasks.all_work() if work is None else work
        self._threads = {
            kind: ThreadPoolExecutor(
                one.at_once, f"helper-{kind}", initializer=pool.work_in_background
            )
            for kind, one in self._work.items()
        }
        self._awake = Awake()
        self._last_work = time.monotonic()
        self._graphics = graphics
        self._reason_to_wait = reason_to_wait
        #: The folder of the storage at home, if this computer sees it.
        self._originals = Vault(originals, "") if originals else None
        self._waits: str | None = None
        self._may_ask = asyncio.Event()
        self.status = Status(graphics=graphics.state.word if graphics else None)

    def _tell(self, **changes: Any) -> None:
        status = replace(self.status, **changes)
        if status != self.status:
            self.status = status
            self._awake.set(status.in_work > 0)
            self._on_status(status)

    # --- the connection ---

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            base_url=self._login.server,
            timeout=_TIMEOUT,
            transport=self._transport,
            headers=HEADERS,
        )

    async def run(self) -> None:
        """Until it is cancelled. Raises ``Removed``."""
        # Of an earlier start that ended without tidying up.
        await asyncio.to_thread(shutil.rmtree, self._folder, True)
        pause = 1.0
        try:
            while True:
                started = time.monotonic()
                try:
                    await self._connected()
                except httpx.HTTPError as exc:
                    logger.warning("the server does not answer: %s", type(exc).__name__)
                    self._tell(state="unreachable", in_work=0)
                end_if_cancelled()
                if time.monotonic() - started > _LONGEST_PAUSE:
                    pause = 1.0
                # Not all helpers at the same moment, once the server is back.
                await asyncio.sleep(pause * random.uniform(0.7, 1.3))
                pause = min(_LONGEST_PAUSE, pause * 2)
        except Removed:
            self._tell(state="removed", in_work=0)
            raise
        finally:
            self._awake.set(False)
            for threads in self._threads.values():
                threads.shutdown(wait=False, cancel_futures=True)

    async def _connected(self) -> None:
        async with self._client() as client:
            # Before the token leaves this computer.
            if await identity_of(client) != self._login.identity:
                logger.warning("another server answers at this address")
                self._tell(state="foreign", in_work=0)
                await asyncio.sleep(_LONGEST_PAUSE)
                return
            client.headers["Authorization"] = f"Bearer {self._login.token}"
            answer = await self._post(
                client,
                "/hello",
                {
                    **program(),
                    "protocol": helpers.PROTOCOL,
                    "hardware_address": await asyncio.to_thread(
                        hardware_address, self._login.server
                    ),
                },
            )
            welcome = answer.json()
            self._tell(server_version=welcome["version"])
            if not welcome["fits"]:
                self._tell(state="outdated", in_work=0)
                await asyncio.sleep(_LATER)
                return
            tasks.limit_pixels(int(welcome["max_megapixels"]))
            running = _Running(client, float(welcome["renew_seconds"]))
            self._tell(state="ready", problem=None)
            self._look_at_the_clock()
            self._show_state(running)
            try:
                async with asyncio.TaskGroup() as group:
                    for kind, work in self._work.items():
                        group.create_task(self._ask(running, kind, work))
                    group.create_task(self._rest())
                    group.create_task(self._keep_hours(running))
            except BaseExceptionGroup as group:
                raise _most_important(group) from group
            finally:
                await self._say_goodbye()

    def _look_at_the_clock(self) -> None:
        self._waits = self._reason_to_wait()
        if self._waits:
            self._may_ask.clear()
        else:
            self._may_ask.set()

    async def _keep_hours(self, running: _Running) -> None:
        """What is in work is finished. Then the server hears that others have to."""
        said_goodbye = False
        while True:
            if not self._waits or self.status.in_work:
                said_goodbye = False
            elif not said_goodbye:
                said_goodbye = True
                await self._say_goodbye()
            await asyncio.sleep(_LOOK_SECONDS)
            self._look_at_the_clock()
            self._show_state(running)

    async def _say_goodbye(self) -> None:
        """So that others get the work at once."""

        async def bye() -> None:
            async with self._client() as client:
                client.headers["Authorization"] = f"Bearer {self._login.token}"
                await client.post("/v1/helper/bye", timeout=3)

        try:
            await asyncio.shield(asyncio.wait_for(bye(), 4))
        except (httpx.HTTPError, TimeoutError):
            pass

    async def _post(
        self, client: httpx.AsyncClient, path: str, body: Any = None
    ) -> httpx.Response:
        with cancellation_first():
            return self._checked(await client.post(f"/v1/helper{path}", json=body))

    @staticmethod
    def _checked(answer: httpx.Response) -> httpx.Response:
        if answer.status_code == 401:
            raise Removed()
        if answer.status_code == 409:
            raise _Lost()
        answer.raise_for_status()
        return answer

    # --- the work ---

    async def _ask(self, running: _Running, kind: str, work: tasks.Work) -> None:
        """One more than it can calculate, whose files arrive in the meantime."""
        places = asyncio.Semaphore(work.at_once + 1)
        async with asyncio.TaskGroup() as group:
            while True:
                await places.acquire()
                await self._may_ask.wait()
                if (left := running.later.get(kind, 0) - time.monotonic()) > 0:
                    await asyncio.sleep(left)
                asked = time.monotonic()
                answer = await self._post(running.client, "/claim", {"kind": kind})
                claim = answer.json()
                self._note_refusal(running, kind, claim["refused"])
                if claim["work"] is None:
                    places.release()
                    if claim["refused"]:
                        await asyncio.sleep(max(1.0, float(claim["retry_seconds"])))
                    elif time.monotonic() - asked < _SOON:
                        # The server is about to end, for example.
                        await asyncio.sleep(_SOON)
                    continue
                task = group.create_task(self._do(running, kind, work, claim["work"]))
                task.add_done_callback(lambda _: places.release())

    def _note_refusal(self, running: _Running, kind: str, reason: str | None) -> None:
        if reason:
            running.refused[kind] = reason
        else:
            running.refused.pop(kind, None)
        self._show_state(running)

    def _show_state(self, running: _Running) -> None:
        reasons = set(running.refused.values())
        if self.status.in_work:
            state = "working"
        elif self._waits:
            state = self._waits
        elif len(running.refused) == len(self._work) and reasons != {"off"}:
            order = ("outdated", "paused", "resting")
            state = next((reason for reason in order if reason in reasons), "ready")
        else:
            state = "ready"
        self._tell(state=state)

    async def _do(
        self, running: _Running, kind: str, work: tasks.Work, task: dict[str, Any]
    ) -> None:
        folder = self._folder / str(task["id"])
        base = f"/work/{task['id']}"
        self._tell(in_work=self.status.in_work + 1, state="working")
        stays = asyncio.create_task(self._stay(running, base))
        try:
            finish = await self._calculate(running, kind, work, task, folder, stays)
            answer = await self._post(running.client, f"{base}/finish", finish)
            if answer.json()["stored"]:
                self._tell(done=self.status.done + 1, problem=None)
            elif finish["state"] == "failed":
                self._tell(failed=self.status.failed + 1, problem=finish["reason"])
        except _Lost:
            logger.info("somebody else has %s %s now", kind, task["id"])
        finally:
            stays.cancel()
            await asyncio.gather(stays, return_exceptions=True)
            await asyncio.to_thread(shutil.rmtree, folder, True)
            self._last_work = time.monotonic()
            self._tell(in_work=self.status.in_work - 1)
            if self._graphics:
                word, note = self._graphics.state
                self._tell(graphics=word, graphics_note=note)
            self._show_state(running)

    async def _calculate(
        self,
        running: _Running,
        kind: str,
        work: tasks.Work,
        task: dict[str, Any],
        folder: Path,
        stays: asyncio.Task[None],
    ) -> dict[str, Any]:
        """What the server is told at the end."""
        base = f"/work/{task['id']}"
        try:
            await asyncio.to_thread(folder.mkdir, parents=True, exist_ok=True)
            for name in task["files"]:
                if name == "original" and await asyncio.to_thread(
                    self._take_from_home, task.get("original_at_home"), folder / name
                ):
                    continue
                await self._load(running.client, f"{base}/files/{name}", folder / name)
            result = await asyncio.get_running_loop().run_in_executor(
                self._threads[kind], tasks.calculate, work, folder, task["details"]
            )
            if stays.done():
                raise _Lost()
            for name in result.files:
                await self._send(running.client, f"{base}/files/{name}", folder / name)
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code >= 500:
                raise
            if exc.response.status_code == 413:
                return {"state": "failed", "reason": "The result is too large to send."}
            # The photo was deleted in the meantime, for example.
            logger.info("the server refuses a file: %s", exc.response.status_code)
            return {"state": "back"}
        except (httpx.HTTPError, _Lost, Removed):
            raise
        except ModelUnavailable:
            # The server may still have them.
            logger.warning("the models could not be loaded")
            self._tell(problem="The models could not be loaded from the internet.")
            running.later[kind] = time.monotonic() + _LATER
            return {"state": "back"}
        except BaseException as exc:
            if isinstance(exc, (asyncio.CancelledError, KeyboardInterrupt, SystemExit)):
                raise
            # A panic in native code is no `Exception`.
            logger.exception("%s failed", kind)
            return {"state": "failed", "reason": f"{type(exc).__name__}: {exc}"[:500]}
        return {"state": "done", "answer": result.answer}

    async def _stay(self, running: _Running, base: str) -> None:
        """Ends when somebody else has the work."""
        while True:
            await asyncio.sleep(running.renew_seconds)
            try:
                await self._post(running.client, f"{base}/renew")
            except httpx.HTTPError:
                # There is time for another attempt.
                continue
            except (_Lost, Removed):
                return

    def _take_from_home(self, known: dict[str, Any] | None, target: Path) -> bool:
        """The original from the storage beside this computer, if it is the same."""
        if self._originals is None or not known:
            return False
        try:
            shutil.copyfile(self._originals.find(known["key"]), target)
            if (target.stat().st_size, checksum(target)) == (
                known["size"],
                known["sha256"],
            ):
                return True
            logger.warning("the original at home is another one")
        except (Refused, OSError) as exc:
            logger.info("the original is not taken from home: %s", type(exc).__name__)
        return False

    async def _load(self, client: httpx.AsyncClient, path: str, target: Path) -> None:
        for attempt in range(_ATTEMPTS):
            try:
                with cancellation_first():
                    await self._load_once(client, path, target)
                return
            except httpx.TransportError:
                if attempt == _ATTEMPTS - 1:
                    raise
                await asyncio.sleep(1 + attempt)

    async def _load_once(
        self, client: httpx.AsyncClient, path: str, target: Path
    ) -> None:
        async with client.stream("GET", f"/v1/helper{path}") as answer:
            if answer.status_code != 200:
                await answer.aread()
            self._checked(answer)
            with target.open("wb") as file:
                async for part in answer.aiter_bytes(_PART):
                    await asyncio.to_thread(file.write, part)

    async def _send(self, client: httpx.AsyncClient, path: str, source: Path) -> None:
        async def parts():
            with source.open("rb") as file:
                while part := await asyncio.to_thread(file.read, _PART):
                    yield part

        for attempt in range(_ATTEMPTS):
            try:
                with cancellation_first():
                    self._checked(
                        await client.put(f"/v1/helper{path}", content=parts())
                    )
                return
            except httpx.TransportError:
                if attempt == _ATTEMPTS - 1:
                    raise
                await asyncio.sleep(1 + attempt)

    async def _rest(self) -> None:
        rested = True
        while True:
            await asyncio.sleep(_REST_AFTER / 2)
            if self.status.in_work:
                rested = False
            elif not rested and time.monotonic() - self._last_work > _REST_AFTER:
                rested = True
                for work in self._work.values():
                    await asyncio.to_thread(work.rest)
