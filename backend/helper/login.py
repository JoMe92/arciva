"""How a helper finds its server again, and how the first contact is made."""

from __future__ import annotations

import json
import os
import platform
import secrets
import socket
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import urlsplit

import httpx

from backend.app.services import helpers, identity
from backend.app.version import VERSION

_FILE = "login.json"


class ConnectError(Exception):
    """The text is for the person in front of the computer."""


@dataclass(frozen=True)
class Login:
    server: str
    name: str
    token: str
    #: The public key of the server. Nobody else gets the token.
    identity: str


#: Browsers let no page send such a name, so the server knows that no website asks, see
#: `KnownHostMiddleware`.
HEADERS = {"Sec-Arciva-Client": "helper"}


def program() -> dict[str, str]:
    return {
        "version": VERSION,
        "source": helpers.source_stamp(),
        "system": sys.platform,
    }


def load(folder: Path) -> Login | None:
    try:
        return Login(**json.loads((folder / _FILE).read_text(encoding="utf-8")))
    except (OSError, ValueError, TypeError):
        return None


def save(folder: Path, login: Login) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    partial = folder / f"{_FILE}.{secrets.token_hex(4)}.tmp"
    descriptor = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as file:
        json.dump(asdict(login), file)
    os.replace(partial, folder / _FILE)


def forget(folder: Path) -> None:
    (folder / _FILE).unlink(missing_ok=True)


def computer_name() -> str:
    return (platform.node() or socket.gethostname() or "Computer").split(".")[0]


def address_of(typed: str) -> str:
    """What people type or copy: "pi", "pi:8000" or the address of any page."""
    typed = typed.strip()
    if "://" not in typed:
        # Names of Tailscale have a certificate, anything else at home has none.
        host = typed.split("/")[0]
        typed = f"{'https' if host.endswith('.ts.net') else 'http'}://{typed}"
    parts = urlsplit(typed)
    try:
        port = parts.port
    except ValueError as exc:
        raise ConnectError("This is not an address.") from exc
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ConnectError("This is not an address.")
    host = f"[{parts.hostname}]" if ":" in parts.hostname else parts.hostname
    return f"{parts.scheme}://{host}{f':{port}' if port else ''}"


async def identity_of(client: httpx.AsyncClient) -> str | None:
    """The public key of whoever answers, if it proves that it has the other part."""
    nonce = secrets.token_urlsafe(32)
    answer = await client.get("/health", params={"nonce": nonce})
    try:
        known = answer.json()
        key = str(known["identity"])
        is_real = identity.is_proof(key, nonce, str(known["proof"]))
    except (ValueError, KeyError, TypeError):
        return None
    return key if is_real else None


def _detail(answer: httpx.Response) -> str:
    try:
        return str(answer.json()["detail"])
    except (ValueError, KeyError, TypeError):
        return f"The server answers with an error ({answer.status_code})."


async def connect(typed: str, code: str, name: str) -> Login:
    """Raises ``ConnectError``."""
    server = address_of(typed)
    try:
        async with httpx.AsyncClient(
            base_url=server, timeout=15, headers=HEADERS
        ) as client:
            key = await identity_of(client)
            if key is None:
                raise ConnectError(
                    "There is another program at this address, or an Arciva that is "
                    "too old."
                )
            answer = await client.post(
                "/v1/helper/connect", json={"code": code, "name": name, **program()}
            )
    except (httpx.HTTPError, httpx.InvalidURL, UnicodeError) as exc:
        raise ConnectError(
            "The server does not answer. Is the address right, and are both computers "
            "in the same network?"
        ) from exc
    if answer.status_code != 201:
        raise ConnectError(_detail(answer))
    given = answer.json()
    if given["identity"] != key:
        raise ConnectError("Another server has answered. Try it again.")
    return Login(server, given["name"], given["token"], key)


async def disconnect(login: Login) -> bool:
    """False if the server does not answer. It may still have this computer then."""
    try:
        async with httpx.AsyncClient(
            base_url=login.server, timeout=10, headers=HEADERS
        ) as client:
            if await identity_of(client) != login.identity:
                return False
            answer = await client.delete(
                "/v1/helper/me", headers={"Authorization": f"Bearer {login.token}"}
            )
    except httpx.HTTPError:
        return False
    return answer.status_code in (204, 401)
