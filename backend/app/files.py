"""For files, without anything of the server, as helpers and windows need it too."""

from __future__ import annotations

import os
import time
from pathlib import Path
from typing import BinaryIO
from uuid import uuid4

REPLACE_ATTEMPTS = 40 if os.name == "nt" else 1


def unfinished_file(folder: Path) -> BinaryIO:
    """A new file to write and then rename. Unlike with `tempfile`, it has the same
    rights as all other files of Arciva."""
    return (folder / f".{uuid4().hex}.part").open("xb")


def replace_patiently(source: Path, target: Path) -> None:
    """Like os.replace, which Windows refuses while anybody has one of the files open.

    That is often a virus scanner, which looks at each new file for a moment.
    """
    for attempt in range(REPLACE_ATTEMPTS):
        try:
            os.replace(source, target)
            return
        except PermissionError:
            if attempt == REPLACE_ATTEMPTS - 1:
                raise
            time.sleep(0.05)
