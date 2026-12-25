"""Requests that prove who sent them, also behind a proxy that can read everything.

A part of RFC 9421 (HTTP Message Signatures) and RFC 9530 (Content-Digest), with one
algorithm and a fixed list of what is signed. Used by the storage at home, which has
something to lose, and by the server that checks it.
"""

from __future__ import annotations

import base64
import binascii
import re
import secrets
import time
from collections.abc import Mapping
from hashlib import sha256
from typing import NamedTuple

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import (
    decode_dss_signature,
    encode_dss_signature,
)
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    PublicFormat,
    load_der_public_key,
)

#: How far the clocks of both sides may differ.
CLOCK_SECONDS = 120
_COVERED = '("@method" "@path" "@query" "content-digest")'
_INPUT = re.compile(
    re.escape(f"arciva={_COVERED}")
    + r';created=(\d{1,12});nonce="([A-Za-z0-9_-]{22,64})"'
    + r';alg="ecdsa-p256-sha256";keyid="([0-9a-f-]{1,64})"'
)
_NUMBER_BYTES = 32


class BadSignature(Exception):
    """Says no more than needed. The reason is for the log."""


class WrongClock(BadSignature):
    """Otherwise right, but too old or from the future."""


class Signed(NamedTuple):
    key_id: str
    created: int
    nonce: str
    #: SHA-256 of the content. Whoever reads the content has to compare it.
    digest: bytes
    base: bytes
    signature: bytes


def _bytes(data: bytes) -> str:
    return f":{base64.b64encode(data).decode('ascii')}:"


def _read_bytes(text: str, prefix: str) -> bytes:
    if not (text.startswith(f"{prefix}:") and text.endswith(":")):
        raise BadSignature("a header has another form")
    try:
        return base64.b64decode(text[len(prefix) + 1 : -1], validate=True)
    except (binascii.Error, ValueError) as exc:
        raise BadSignature("a header is not base64") from exc


def _base(method: str, path: str, query: str, digest: str, parameters: str) -> bytes:
    lines = (
        f'"@method": {method.upper()}',
        f'"@path": {path}',
        f'"@query": ?{query}',
        f'"content-digest": {digest}',
        f'"@signature-params": {parameters}',
    )
    return "\n".join(lines).encode("utf-8")


def public_text(key: ec.EllipticCurvePublicKey) -> str:
    der = key.public_bytes(Encoding.DER, PublicFormat.SubjectPublicKeyInfo)
    return base64.b64encode(der).decode("ascii")


def load_public(text: str) -> ec.EllipticCurvePublicKey:
    """Raises ValueError if it is no key of the curve P-256."""
    try:
        key = load_der_public_key(base64.b64decode(text, validate=True))
    except Exception as exc:
        raise ValueError("This is no key.") from exc
    if not isinstance(key, ec.EllipticCurvePublicKey) or not isinstance(
        key.curve, ec.SECP256R1
    ):
        raise ValueError("This is a key of another kind.")
    return key


def sign(
    key: ec.EllipticCurvePrivateKey,
    key_id: str,
    method: str,
    path: str,
    query: str = "",
    content: bytes = b"",
) -> dict[str, str]:
    """The headers to send."""
    digest = f"sha-256={_bytes(sha256(content).digest())}"
    parameters = (
        f"{_COVERED};created={int(time.time())}"
        f';nonce="{secrets.token_urlsafe(24)}"'
        f';alg="ecdsa-p256-sha256";keyid="{key_id}"'
    )
    der = key.sign(_base(method, path, query, digest, parameters), ec.ECDSA(SHA256()))
    r, s = decode_dss_signature(der)
    raw = r.to_bytes(_NUMBER_BYTES, "big") + s.to_bytes(_NUMBER_BYTES, "big")
    return {
        "Content-Digest": digest,
        "Signature-Input": f"arciva={parameters}",
        "Signature": f"arciva={_bytes(raw)}",
    }


def read(headers: Mapping[str, str], method: str, path: str, query: str) -> Signed:
    """What the headers claim. Nothing is checked yet. Raises BadSignature."""
    given = headers.get("signature-input", "")
    found = _INPUT.fullmatch(given)
    if found is None:
        raise BadSignature("not signed, or in another way")
    digest = headers.get("content-digest", "")
    content = _read_bytes(digest, "sha-256=")
    signature = _read_bytes(headers.get("signature", ""), "arciva=")
    if len(content) != 32 or len(signature) != 2 * _NUMBER_BYTES:
        raise BadSignature("a header has the wrong length")
    parameters = given.removeprefix("arciva=")
    return Signed(
        key_id=found[3],
        created=int(found[1]),
        nonce=found[2],
        digest=content,
        base=_base(method, path, query, digest, parameters),
        signature=signature,
    )


class Checker:
    """Checks signatures, and accepts each request only once."""

    def __init__(self) -> None:
        self._seen: dict[tuple[str, str], float] = {}
        # What was sent before this start could be a repetition that nobody remembers.
        self._start = int(time.time())

    def check(self, signed: Signed, public_key: str) -> None:
        """Raises BadSignature."""
        r = int.from_bytes(signed.signature[:_NUMBER_BYTES], "big")
        s = int.from_bytes(signed.signature[_NUMBER_BYTES:], "big")
        try:
            load_public(public_key).verify(
                encode_dss_signature(r, s), signed.base, ec.ECDSA(SHA256())
            )
        except (InvalidSignature, ValueError) as exc:
            raise BadSignature("the signature is wrong") from exc
        moment = time.time()
        if abs(moment - signed.created) > CLOCK_SECONDS:
            raise WrongClock("too old or from the future")
        if signed.created < self._start - 1:
            raise BadSignature("from before the start")
        for known, until in list(self._seen.items()):
            if until >= moment:
                break
            del self._seen[known]
        key = (signed.key_id, signed.nonce)
        if key in self._seen:
            raise BadSignature("sent before")
        # As long as the time alone would let it pass.
        self._seen[key] = moment + 2 * CLOCK_SECONDS + 1
