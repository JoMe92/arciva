"""Download RAW files of many cameras for tests.

The files come from https://raw.pixls.us, where photographers publish them as CC0.
They are stored in a folder that git ignores:

    python tools/raw_tests/download_samples.py [part of a name ...]
"""

from __future__ import annotations

import hashlib
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / "backend/tests/fixtures/local/raw"
SAMPLES = Path(__file__).with_name("samples.txt")
URL = "https://raw.pixls.us/getfile.php/{number}/nice/sample"


def download(line: str) -> str:
    sha256, number, name = line.split()
    path = TARGET / name
    if path.exists():
        return f"{name}: already there"
    request = urllib.request.Request(
        URL.format(number=number), headers={"User-Agent": "raw-samples"}
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            data = response.read()
    except OSError as exc:
        return f"{name}: FAILED ({exc})"
    if hashlib.sha256(data).hexdigest() != sha256:
        return f"{name}: FAILED (wrong checksum, {len(data)} bytes)"
    partial = path.with_suffix(".part")
    partial.write_bytes(data)
    partial.replace(path)
    return f"{name}: {len(data) / 1e6:.1f} MB"


def main() -> int:
    wanted = [argument.lower() for argument in sys.argv[1:]]
    lines = [
        line
        for line in SAMPLES.read_text().splitlines()
        if not wanted or any(part in line.lower() for part in wanted)
    ]
    TARGET.mkdir(parents=True, exist_ok=True)
    failed = False
    # The server is run by volunteers, so only a few at a time.
    with ThreadPoolExecutor(3) as pool:
        for message in pool.map(download, lines):
            failed |= "FAILED" in message
            print(message, flush=True)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
