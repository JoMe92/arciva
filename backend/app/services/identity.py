"""Shows that a server is the one that somebody knows already.

Without HTTPS, everybody can answer at the address of a server: another device in a
foreign network, or another program on the same computer. So the server signs a number
that only the asking side knows. Its key follows from `SECRET_KEY`.
"""

from __future__ import annotations

import base64
from functools import lru_cache

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    PublicFormat,
    load_der_public_key,
)

#: What may be signed: a random number of 128 bits or more, and nothing with a meaning.
NONCE = r"^[A-Za-z0-9_-]{22,86}$"
#: Of the curve P-256, which all versions of Android know.
_ORDER = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551


@lru_cache(maxsize=2)
def _key(secret_key: str) -> ec.EllipticCurvePrivateKey:
    # Longer than the order, so that all keys are equally likely.
    kdf = HKDF(algorithm=SHA256(), length=48, salt=None, info=b"arciva-identity-1")
    number = int.from_bytes(kdf.derive(secret_key.encode("utf-8")), "big")
    return ec.derive_private_key(number % (_ORDER - 1) + 1, ec.SECP256R1())


def _message(nonce: str) -> bytes:
    return b"arciva-identity-1\n" + nonce.encode("ascii")


def public_key(secret_key: str) -> str:
    der = _key(secret_key).public_key()
    return base64.b64encode(
        der.public_bytes(Encoding.DER, PublicFormat.SubjectPublicKeyInfo)
    ).decode("ascii")


def prove(secret_key: str, nonce: str) -> str:
    signature = _key(secret_key).sign(_message(nonce), ec.ECDSA(SHA256()))
    return base64.b64encode(signature).decode("ascii")


def is_proof(identity: str, nonce: str, proof: str) -> bool:
    """Whether the server with this public key has signed the number."""
    try:
        key = load_der_public_key(base64.b64decode(identity, validate=True))
        if not isinstance(key, ec.EllipticCurvePublicKey):
            return False
        signature = base64.b64decode(proof, validate=True)
        key.verify(signature, _message(nonce), ec.ECDSA(SHA256()))
    except (ValueError, InvalidSignature):
        return False
    return True


def _purpose(name: str, text: str) -> bytes:
    # Never the same as the message of a number, or somebody could ask for a signature.
    return f"arciva-{name}-1\n{text}".encode("utf-8")


def sign_text(secret_key: str, purpose: str, text: str) -> str:
    signature = _key(secret_key).sign(_purpose(purpose, text), ec.ECDSA(SHA256()))
    return base64.b64encode(signature).decode("ascii")


def is_signed(identity: str, purpose: str, text: str, signature: str) -> bool:
    """Whether the server with this public key has signed the text for this purpose."""
    try:
        key = load_der_public_key(base64.b64decode(identity, validate=True))
        if not isinstance(key, ec.EllipticCurvePublicKey):
            return False
        given = base64.b64decode(signature, validate=True)
        key.verify(given, _purpose(purpose, text), ec.ECDSA(SHA256()))
    except (ValueError, InvalidSignature):
        return False
    return True
