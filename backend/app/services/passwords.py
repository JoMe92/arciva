"""Which passwords are good enough.

Length helps most. The list holds passwords that attackers try first, because many people
chose them before: those with at least twelve characters among the 300,000 most common ones
of SecLists (MIT license, https://github.com/danielmiessler/SecLists).
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

MIN_LENGTH = 12
#: Long enough for every password manager. More would only cost time.
MAX_LENGTH = 256
MIN_GALLERY_LENGTH = 8
#: The first ones that anybody tries. The list below only has longer ones.
_COMMON_SHORT = (
    "password",
    "passwort",
    "iloveyou",
    "sunshine",
    "football",
    "baseball",
    "princess",
    "superman",
    "trustno1",
    "starwars",
    "whatever",
    "schatzi",
    "hochzeit",
    "wedding",
    "gallery",
    "galerie",
    "arciva",
)
#: Neighbours on a keyboard and in the alphabet.
_ROWS = ("01234567890", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "qwertzuiop")
_COMMON = Path(__file__).resolve().parents[1] / "data" / "common_passwords.txt"


@lru_cache
def _common() -> frozenset[str]:
    return frozenset(_COMMON.read_text(encoding="utf-8").split("\n"))


def problem(password: str, email: str = "") -> str | None:
    """Why this password is not accepted, as a sentence."""
    if len(password) < MIN_LENGTH:
        return f"Use at least {MIN_LENGTH} characters for the password."
    if len(password) > MAX_LENGTH:
        return f"Use at most {MAX_LENGTH} characters for the password."
    plain = password.casefold().strip()
    if plain in _common() or len(set(plain)) < 5:
        return "This password is easy to guess. Please choose another one."
    # The name of the account and of the program say nothing new to an attacker.
    rest = plain
    for known in (email.casefold(), email.casefold().split("@")[0], "arciva"):
        if len(known) >= 3:
            rest = rest.replace(known, "")
    if len(rest) < 6:
        return "This password is too close to your email address."
    return None


def gallery_problem(password: str) -> str | None:
    """The same for the password of a gallery, which visitors often type on a phone."""
    if len(password) < MIN_GALLERY_LENGTH:
        return f"Use at least {MIN_GALLERY_LENGTH} characters."
    plain = password.casefold()
    # What is left without the digits and signs that people add to a word.
    word = plain.strip("0123456789!?.-_")
    in_row = any(plain in row or plain in row[::-1] for row in _ROWS)
    if (
        in_row
        or plain in _common()
        or plain in _COMMON_SHORT
        or word in _COMMON_SHORT
        or len(set(plain)) < 4
    ):
        return "This password is easy to guess. Please choose another one."
    return None
