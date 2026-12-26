from __future__ import annotations

import hashlib
import uuid
import zipfile
from datetime import datetime
from io import BytesIO

import pytest
import time
from sqlalchemy import select

from backend.app import models
from backend.app.services import originals_archive
from backend.app.services.http_range import parse_range
from backend.app.services.originals_archive import Archive, Member
from backend.app.storage import PosixStorage

USER_ID = uuid.UUID("12345678-1234-5678-1234-567812345678")


TIME = datetime(2024, 3, 14, 9, 26, 53)


@pytest.fixture
def members(tmp_path):
    file = tmp_path / "large"
    file.write_bytes(bytes(range(256)) * 40)
    return [
        Member("2024/03/14/a.jpg", TIME, 5, b"photo"),
        Member("2024/03/14/größe.jpg", TIME, 10_240, file),
        Member("1970/01/01/b.jpg", datetime(1970, 5, 6), 0, b""),
        Member("2024/03/14/c.jpg", TIME, 5, b"photo"),
    ]


class _Stream(BytesIO):
    def seekable(self):
        return False

    def tell(self):
        raise OSError


def _by_the_library(members):
    """The same archive from the standard library."""
    target = _Stream()
    with zipfile.ZipFile(target, "w") as archive:
        for member in members:
            year = member.time.year
            time = (
                member.time.timetuple()[:6] if year >= 1980 else (1980, 1, 1, 0, 0, 0)
            )
            info = zipfile.ZipInfo(member.name, time)
            info.external_attr = 0o644 << 16
            info.create_system = 3  # Unix, also when the test runs on Windows
            large = member.size * 1.05 > zipfile.ZIP64_LIMIT
            content = member.source
            with archive.open(info, "w", force_zip64=large) as file:
                file.write(
                    content if isinstance(content, bytes) else content.read_bytes()
                )
    return target.getvalue()


# The other limits make files, archive and their number too large for 32 and 16 bits.
@pytest.mark.parametrize("limit", [zipfile.ZIP64_LIMIT, 10_500, 6000, 100])
@pytest.mark.parametrize("count", [zipfile.ZIP_FILECOUNT_LIMIT, 3])
def test_every_part_is_right(monkeypatch, members, limit, count):
    monkeypatch.setattr(zipfile, "ZIP64_LIMIT", limit)
    monkeypatch.setattr(zipfile, "ZIP_FILECOUNT_LIMIT", count)
    archive = Archive(members)
    data = b"".join(archive.write())
    assert data == _by_the_library(members)
    assert len(data) == archive.size
    for start in [*range(0, 300), *range(10_200, len(data))]:
        # As after a restart of the server, which has seen none of the files.
        originals_archive._checksums.clear()
        assert b"".join(archive.write(start)) == data[start:]
    for start, stop in ((0, 1), (3, 70), (90, 9000), (5000, 5001), (200, len(data))):
        assert b"".join(archive.write(start, stop)) == data[start:stop]
    with zipfile.ZipFile(BytesIO(data)) as zipped:
        assert zipped.testzip() is None
        assert zipped.namelist() == [member.name for member in members]


def test_continuing_reads_no_file_again(members, monkeypatch):
    archive = Archive(members)
    data = b"".join(archive.write())
    monkeypatch.setattr(originals_archive, "_read", None)
    start = len(data) - 200
    assert b"".join(archive.write(start)) == data[start:]


def test_shorter_file_breaks_the_download(tmp_path):
    file = tmp_path / "photo"
    file.write_bytes(b"123")
    with pytest.raises(OSError):
        list(Archive([Member("photo", TIME, 4, file)]).write())


def test_ranges():
    expected = {
        "bytes=0-": (0, 100),
        "bytes=40-49": (40, 50),
        "bytes=40-400": (40, 100),
        "bytes=-10": (90, 100),
        "bytes=-400": (0, 100),
        "bytes=9-8": None,
        "bytes=0-1,5-6": None,
        "bytes=-": None,
        "photos=1-2": None,
        " bytes = 40 - 49 ": (40, 50),
        "bytes=40": None,
        "bytes=4 0-49": None,
        "bytes=²-": None,
        "": None,
    }
    assert {header: parse_range(header, 100) for header in expected} == expected
    for header in ("bytes=100-", "bytes=-0", f"bytes={'9' * 5000}-"):
        with pytest.raises(ValueError):
            parse_range(header, 100)


@pytest.mark.alone
@pytest.mark.parametrize("start", ["", "bytes=", "bytes=1-", "bytes=-"])
def test_long_header_does_not_stop_the_server(start):
    began = time.perf_counter()
    assert parse_range(f"{start}{' ' * 60_000}x", 100) is None
    # It was minutes, in which nobody else got an answer.
    assert time.perf_counter() - began < 1


@pytest.mark.asyncio
async def test_download_all_originals(client, TestSessionLocal):
    before = (await client.get("/v1/image-hub/originals")).json()
    storage = PosixStorage.from_env()
    contents = [uuid.uuid4().bytes for _ in range(4)]
    async with TestSessionLocal() as db:
        for index, content in enumerate(contents):
            sha = hashlib.sha256(content).hexdigest()
            path = storage.original_path_for(sha, ".jpg")
            if index != 2:
                path.write_bytes(content)
            db.add(
                models.Asset(
                    user_id=USER_ID,
                    original_filename="Same: name.jpg" if index < 3 else "Trash.jpg",
                    mime="image/jpeg",
                    size_bytes=len(content),
                    sha256=sha,
                    status=models.AssetStatus.READY,
                    storage_uri=storage.storage_key_for(path),
                    taken_at=datetime(1999, 5, 6, 12, index),
                    trashed_at=datetime(2024, 1, 1) if index == 3 else None,
                )
            )
        await db.commit()

    size = (await client.get("/v1/image-hub/originals")).json()
    assert size["photos"] == before["photos"] + 3
    assert size["bytes"] == before["bytes"] + 48

    response = await client.get(
        "/v1/image-hub/originals.zip", headers={"Accept-Encoding": "gzip"}
    )
    assert response.headers["content-type"] == "application/zip"
    assert "content-encoding" not in response.headers
    assert int(response.headers["content-length"]) == len(response.content)
    with zipfile.ZipFile(BytesIO(response.content)) as archive:
        assert archive.testzip() is None
        names = [name for name in archive.namelist() if name.startswith("1999/05/06/")]
        assert names == ["1999/05/06/Same- name.jpg", "1999/05/06/Same- name-1.jpg"]
        assert [archive.read(name) for name in names] == contents[:2]
        missing = archive.read(originals_archive.MISSING_FILES).decode()
        assert "1999/05/06/Same- name-2.jpg" in missing

    # The connection broke, and the browser asks for the rest.
    url, etag = "/v1/image-hub/originals.zip", response.headers["etag"]
    data = response.content
    middle = len(data) // 2
    ask = {"Range": f"bytes={middle}-", "If-Range": etag}
    rest = await client.get(url, headers=ask)
    assert rest.status_code == 206
    assert (
        rest.headers["content-range"] == f"bytes {middle}-{len(data) - 1}/{len(data)}"
    )
    assert rest.content == data[middle:]
    wrong = await client.get(url, headers={"Range": f"bytes={len(data)}-"})
    assert wrong.status_code == 416
    # Other photos: the archive starts again.
    async with TestSessionLocal() as db:
        asset = await db.scalar(
            select(models.Asset).where(
                models.Asset.taken_at == datetime(1999, 5, 6, 12)
            )
        )
        asset.trashed_at = datetime(2024, 1, 1)
        await db.commit()
    again = await client.get(url, headers=ask)
    assert again.status_code == 200
    assert again.headers["etag"] != etag
    assert int(again.headers["content-length"]) == len(again.content)
