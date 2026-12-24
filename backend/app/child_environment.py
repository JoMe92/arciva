"""What other programs that Arciva starts get to see of its environment."""

from __future__ import annotations

import os

#: Everything else stays here, above all the passwords of the database and of cookies.
_KEPT = (
    "PATH",
    "HOME",
    "LANG",
    "LC_ALL",
    "LD_LIBRARY_PATH",
    "PERL5LIB",
    "SYSTEMROOT",
    "WINDIR",
    "TMPDIR",
    "TEMP",
    "TMP",
)


def without_secrets() -> dict[str, str]:
    return {name: os.environ[name] for name in _KEPT if name in os.environ}
