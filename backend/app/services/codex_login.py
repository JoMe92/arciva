"""One device login per account. Only Codex handles the ChatGPT credentials."""

from __future__ import annotations

import asyncio
import json
import re
from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid4

from ..version import VERSION
from . import assistants

# Never direct somebody to an address from a CLI diagnostic or a custom issuer.
_DEVICE_PAGE = "https://auth.openai.com/codex/device"
_LOGIN_SECONDS = 15 * 60


@dataclass
class _Login:
    id: UUID
    code: asyncio.Future[str | None]
    task: asyncio.Task[None]


_logins: dict[UUID, _Login] = {}


def pending(user_id: UUID, attempt: UUID) -> bool:
    login = _logins.get(user_id)
    return login is not None and login.id == attempt


async def cancel(user_id: UUID, attempt: UUID | None = None) -> None:
    login = _logins.get(user_id)
    if login and (attempt is None or login.id == attempt):
        login.task.cancel()
        await asyncio.gather(login.task, return_exceptions=True)


async def close() -> None:
    await asyncio.gather(*(cancel(user_id) for user_id in list(_logins)))


async def start(user_id: UUID) -> tuple[UUID, str | None]:
    """Returns the code, None if signed in already or an empty string on failure."""
    # Reopening settings or a second tap must not start a competing token exchange.
    login = _logins.get(user_id)
    if login is None:
        code = asyncio.get_running_loop().create_future()
        task = asyncio.create_task(_run(user_id, code))
        login = _Login(uuid4(), code, task)
        _logins[user_id] = login

        def finished(_: asyncio.Task[None]) -> None:
            _logins.pop(user_id, None)
            if not code.done():
                code.set_result("")

        task.add_done_callback(finished)
    return login.id, await asyncio.shield(login.code)


async def _run(user_id: UUID, code: asyncio.Future[str | None]) -> None:
    process = None
    try:
        async with asyncio.timeout(assistants.STATUS_TIMEOUT_SECONDS):
            if await assistants.signed_in(user_id, "codex"):
                code.set_result(None)
                return
            process = await assistants._start(user_id, ["app-server"], program="codex")
            assert process.stdin and process.stdout
            reader, writer = process.stdout, process.stdin
            client = {"name": "arciva", "title": "Arciva", "version": VERSION}
            await _request(reader, writer, 1, "initialize", {"clientInfo": client})
            writer.write(b'{"method":"initialized"}\n')
            result = await _request(
                reader, writer, 2, "account/login/start", {"type": "chatgptDeviceCode"}
            )
            value = result.get("userCode")
            login_id = result.get("loginId")
            if (
                result.get("type") != "chatgptDeviceCode"
                or result.get("verificationUrl") != _DEVICE_PAGE
                or not isinstance(login_id, str)
                or not login_id
                or not isinstance(value, str)
                or not re.fullmatch(r"[A-Z0-9]{4,6}-[A-Z0-9]{4,6}", value)
            ):
                return
            code.set_result(value)

        async with asyncio.timeout(_LOGIN_SECONDS):
            while True:
                message = await _read(reader)
                if message.get("method") == "account/login/completed":
                    params = message.get("params")
                    if isinstance(params, dict) and params.get("loginId") == login_id:
                        return
    except (OSError, ValueError, TimeoutError, assistants.NotReady):
        # The settings check login status themselves. Never forward a CLI diagnostic.
        return
    finally:
        if process:
            # A launcher may have passed the input pipe on to a child process.
            if process.stdin:
                process.stdin.close()
            await assistants._end(process)


async def _read(reader: asyncio.StreamReader) -> dict[str, Any]:
    message = json.loads(await reader.readline())
    if not isinstance(message, dict):
        raise ValueError
    return message


async def _request(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
    number: int,
    method: str,
    params: dict[str, Any],
) -> dict[str, Any]:
    request = {"method": method, "id": number, "params": params}
    writer.write(json.dumps(request).encode() + b"\n")
    await writer.drain()
    while True:
        message = await _read(reader)
        if message.get("id") == number:
            result = message.get("result")
            if not isinstance(result, dict):
                raise ValueError
            return result
