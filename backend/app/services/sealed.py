"""Secrets that the application has to read again, unlike passwords.

They are encrypted in the database, so that a copy of it or a backup opens no gallery
and replaces nobody's phone. The key comes from `SECRET_KEY`, which is not in there.
"""

from __future__ import annotations

import base64
import hashlib
import logging
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from ..deps import get_settings

logger = logging.getLogger("arciva.security")


@lru_cache(maxsize=2)
def _box(secret_key: str) -> Fernet:
    kdf = HKDF(algorithm=SHA256(), length=32, salt=None, info=b"arciva-sealed-1")
    return Fernet(base64.urlsafe_b64encode(kdf.derive(secret_key.encode("utf-8"))))


def seal(text: str) -> str:
    box = _box(get_settings().secret_key)
    return box.encrypt(text.encode("utf-8")).decode("ascii")


def unseal(sealed: str | None) -> str | None:
    """None if there is nothing, or if `SECRET_KEY` was another one."""
    if not sealed:
        return None
    try:
        box = _box(get_settings().secret_key)
        return box.decrypt(sealed.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        logger.warning("a stored secret cannot be read, as SECRET_KEY has changed")
        return None


def fingerprint(token: str) -> str:
    """Finds a random token without storing it. Too long to be guessed from this."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
