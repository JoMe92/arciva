"""Runs the Perl of exiftool on Windows in the program of Arciva.

Windows only starts programs in a container that it can put at any address. The file
perl.exe is not made for that, but the library with all of Perl is.

    python -m backend.app.exiftool_perl <library of Perl> <script> [arguments]
"""

from __future__ import annotations

import ctypes
import os
import sys

#: In a packed application there is no Python that could run a module.
FROZEN_OPTION = "--run-exiftool"


def main(arguments: list[str]) -> int:
    library, *rest = arguments
    perl = ctypes.CDLL(library)
    # Like perl.exe does. The first argument is the name of the program.
    texts = [argument.encode("mbcs") for argument in ("perl", *rest)]
    given = (ctypes.c_char_p * (len(texts) + 1))(*texts, None)
    return perl.RunPerl(len(texts), given, None)


if __name__ == "__main__":
    # Perl has closed what belongs to Python as well.
    os._exit(main(sys.argv[1:]))
