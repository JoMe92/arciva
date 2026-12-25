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
from backend.app.services.home_words import commitment, new_number, words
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
    #: The server shows them as well.
    words: str
    #: Somebody has compared the words.
    confirmed: bool
    since: str

    @property
    def key(self) -> ec.EllipticCurvePrivateKey:
        key = load_pem_private_key(self.private_key.encode("ascii"), None)
        if not isinstance(key, ec.EllipticCurvePrivateKey):
            raise ValueError("another kind of key")
        return key


def load(folder: Path) -> Login | None:
    try:
        return Login(**read_json(folder / _FILE))
    except TypeError:
        return None


def save(folder: Path, login: Login) -> None:
    write_json(folder / _FILE, asdict(login))


def forget(folder: Path) -> None:
    (folder / _FILE).unlink(missing_ok=True)


#: Browsers let no page send such a name, so the server knows that no website asks, see
#: `KnownHostMiddleware`.
HEADERS = {"Sec-Arciva-Client": "storage"}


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
    public, number = signed_requests.public_text(key.public_key()), new_number()
    path = "/v1/storage/connect"
    content = json.dumps(
        {
            "code": code,
            "name": name,
            "public_key": public,
            "folder_mark": folder_mark,
            "commitment": commitment(number),
            **program(),
        }
    ).encode("utf-8")

    async def send(
        client: httpx.AsyncClient, key_id: str, path: str, content: bytes
    ) -> httpx.Response:
        headers = signed_requests.sign(key, key_id, "POST", path, "", content)
        headers["Content-Type"] = "application/json"
        return await client.post(path, content=content, headers=headers)

    try:
        async with httpx.AsyncClient(
            base_url=server, timeout=15, transport=transport, headers=HEADERS
        ) as client:
            identity = await identity_of(client)
            if identity is None:
                raise ConnectError(
                    "There is another program at this address, or an Arciva that is "
                    "too old."
                )
            answer = await send(client, _NOBODY, path, content)
            if answer.status_code != 201:
                raise ConnectError(detail_of(answer))
            given = answer.json()
            known_as, given_name = str(UUID(given["id"])), str(given["name"])
            theirs = given["number"]
            if given["identity"] != identity:
                raise ConnectError("Another server has answered. Try it again.")
            if not isinstance(theirs, str):
                raise TypeError
            # Only now, see `home_words`.
            content = json.dumps({"number": number}).encode("utf-8")
            answer = await send(client, known_as, "/v1/storage/number", content)
            if answer.status_code != 204:
                raise ConnectError(detail_of(answer))
    except (httpx.HTTPError, httpx.InvalidURL, UnicodeError) as exc:
        raise ConnectError("The server does not answer. Is the address right?") from exc
    except (ValueError, KeyError, TypeError) as exc:
        raise ConnectError("The answer of the server makes no sense.") from exc
    return Login(
        server=server,
        id=known_as,
        name=given_name,
        identity=identity,
        private_key=key.private_bytes(
            Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()
        ).decode("ascii"),
        folder=str(folder),
        folder_mark=folder_mark,
        words=words(identity, public, number, theirs),
        confirmed=False,
        since=since,
    )
