"""Downloads what the desktop application brings along, and checks every file.

The versions are fixed here, so that every build is the same.
"""

from __future__ import annotations

import hashlib
import io
import shutil
import sys
import tarfile
import urllib.request
import zipfile
from pathlib import Path

TOOLS = Path(__file__).resolve().parent / "tools"

EXIFTOOL = "13.70"
SOURCE = "https://sourceforge.net/projects/exiftool/files"
EXIFTOOL_WINDOWS = (
    f"{SOURCE}/exiftool-{EXIFTOOL}_64.zip/download",
    "e57d6ad01bbfe958f42fecdf9d5ff9aaa8ab6307910fc7a9fef0a34454fabd77",
)
EXIFTOOL_PERL = (
    f"{SOURCE}/Image-ExifTool-{EXIFTOOL}.tar.gz/download",
    "ccbdf91d0d1ce9e2178f543eade27fc68353b9ee9f69f153d97506a4705484b9",
)
# The same file as in the Dockerfile.
ORIENTATION_MODEL = (
    "https://huggingface.co/DuarteBarbosa/deep-image-orientation-detection/resolve/"
    "9bc7687b9fd5152e220084ca23e13e7fa1daec38/orientation_model_v2_0.9882.onnx",
    "cffe911c1dff47fbfbbd90110aaab9c07134645c460d35b3ae8832079bea91ba",
)


def download(url: str, sha256: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "curl/8"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                data = response.read()
            break
        except OSError:
            if attempt == 2:
                raise
    found = hashlib.sha256(data).hexdigest()
    if found != sha256:
        raise SystemExit(f"{url} has the hash {found} instead of {sha256}")
    return data


def fetch_exiftool() -> None:
    target = TOOLS / "exiftool"
    unpacked = TOOLS / "unpacked"
    for folder in (target, unpacked):
        shutil.rmtree(folder, ignore_errors=True)
    if sys.platform == "win32":
        with zipfile.ZipFile(io.BytesIO(download(*EXIFTOOL_WINDOWS))) as archive:
            archive.extractall(unpacked)
        (folder,) = unpacked.iterdir()
        target.mkdir()
        shutil.move(folder / "exiftool_files", target / "exiftool_files")
        # With this name, it does not wait for a key at the end.
        shutil.move(folder / "exiftool(-k).exe", target / "exiftool.exe")
    else:
        with tarfile.open(fileobj=io.BytesIO(download(*EXIFTOOL_PERL))) as archive:
            archive.extractall(unpacked, filter="data")
        (folder,) = unpacked.iterdir()
        target.mkdir()
        shutil.move(folder / "exiftool", target / "exiftool")
        shutil.move(folder / "lib", target / "lib")
    shutil.rmtree(unpacked)


def fetch_model() -> None:
    target = TOOLS / "models" / "orientation.onnx"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(download(*ORIENTATION_MODEL))


if __name__ == "__main__":
    TOOLS.mkdir(exist_ok=True)
    fetch_exiftool()
    fetch_model()
    print(f"Tools are in {TOOLS}")
