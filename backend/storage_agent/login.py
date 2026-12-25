"""How the storage finds its server again, and how the first contact is made."""

from __future__ import annotations

import json
import logging
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

import httpx
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
    load_pem_private_key,
)

from backend.app.services import signed_requests
from backend.app.services.home_words import words
from backend.app.version import VERSION
from backend.helper.login import ConnectError, address_of, identity_of

from .limits import read_json, write_json

logger = logging.getLogger("arciva.storage")

PROTOCOL = 1
_FILE = "login.json"
#: Before it is connected, it has no number yet.
_NOBODY = "0"


@dataclass(frozen=True)
class Login:
    server: str
    id: str
    name: str
    #: Public key of the server. Orders of others are refused.
    identity: str
    #: The other part of what the server knows. Never leaves this computer.
    private_key: str
    folder: str
    folder_mark: str
    #: Somebody has compared the words.
    confirmed: bool
    since: str

    @property
    def key(self) -> ec.EllipticCurvePrivateKey:
        key = load_pem_private_key(self.private_key.encode("ascii"), None)
        if not isinstance(key, ec.EllipticCurvePrivateKey):
            raise ValueError("another kind of key")
        return key

    @property
    def words(self) -> str:
        return words(self.identity, signed_requests.public_text(self.key.public_key()))


def load(folder: Path) -> Login | None:
    try:
        return Login(**read_json(folder / _FILE))
    except TypeError:
        return None


def save(folder: Path, login: Login) -> None:
    write_json(folder / _FILE, asdict(login))


def forget(folder: Path) -> None:
    (folder / _FILE).unlink(missing_ok=True)


def program() -> dict[str, str | int]:
    return {"version": VERSION, "system": sys.platform, "protocol": PROTOCOL}


def _is_private(host: str) -> bool:
    return host in ("localhost", "127.0.0.1", "::1") or host.endswith(".ts.net")


def safe_address(typed: str) -> str:
    """Only with HTTPS, as photos are sent. Raises `ConnectError`."""
    if "://" not in typed:
        host = typed.strip().split("/")[0].partition(":")[0]
        typed = typed if _is_private(host) else f"https://{typed.strip()}"
    address = address_of(typed)
    parts = urlsplit(address)
    if parts.scheme != "https" and not _is_private(parts.hostname or ""):
        raise ConnectError(
            "The address has to begin with https://. Otherwise others could read the "
            "photos on their way."
        )
    return address


def detail_of(answer: httpx.Response) -> str:
    try:
        return str(answer.json()["detail"])[:300]
    except (ValueError, KeyError, TypeError):
        return f"The server answers with an error ({answer.status_code})."


async def connect(
    typed: str,
    code: str,
    name: str,
    folder: Path,
    folder_mark: str,
    since: str,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> Login:
    """Raises `ConnectError`."""
    server = safe_address(typed)
    key = ec.generate_private_key(ec.SECP256R1())
    public = signed_requests.public_text(key.public_key())
    path = "/v1/storage/connect"
    content = json.dumps(
        {
            "code": code,
            "name": name,
            "public_key": public,
            "folder_mark": folder_mark,
            **program(),
        }
    ).encode("utf-8")
    try:
        async with httpx.AsyncClient(
            base_url=server, timeout=15, transport=transport
        ) as client:
            identity = await identity_of(client)
            if identity is None:
                raise ConnectError(
                    "There is another program at this address, or an Arciva that is "
                    "too old."
                )
            answer = await client.post(
                path,
                content=content,
                headers={
                    "Content-Type": "application/json",
                    **signed_requests.sign(key, _NOBODY, "POST", path, "", content),
                },
            )
    except (httpx.HTTPError, httpx.InvalidURL, UnicodeError) as exc:
        raise ConnectError("The server does not answer. Is the address right?") from exc
    if answer.status_code != 201:
        raise ConnectError(detail_of(answer))
    try:
        given = answer.json()
        number, given_name = str(UUID(given["id"])), str(given["name"])
        if given["identity"] != identity:
            raise ConnectError("Another server has answered. Try it again.")
    except (ValueError, KeyError, TypeError) as exc:
        raise ConnectError("The answer of the server makes no sense.") from exc
    return Login(
        server=server,
        id=number,
        name=given_name,
        identity=identity,
        private_key=key.private_bytes(
            Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()
        ).decode("ascii"),
        folder=str(folder),
        folder_mark=folder_mark,
        confirmed=False,
        since=since,
    )
