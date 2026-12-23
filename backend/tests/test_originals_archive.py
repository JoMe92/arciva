from __future__ import annotations

import hashlib
import uuid
import zipfile
from datetime import datetime
from io import BytesIO

import pytest

from backend.app import models
from backend.app.services import originals_archive
from backend.app.services.originals_archive import (
    Member,
    archive_size,
    write_archive,
)
from backend.app.storage import PosixStorage

USER_ID = uuid.UUID("12345678-1234-5678-1234-567812345678")


def test_size_is_exact(monkeypatch, tmp_path):
    file = tmp_path / "large"
    file.write_bytes(bytes(range(256)) * 40)
    time = datetime(2024, 3, 14, 9, 26, 53)
    members = [
        Member("2024/03/14/a.jpg", time, 5, b"photo"),
        Member("2024/03/14/größe.jpg", time, 10_240, file),
        Member("1970/01/01/b.jpg", datetime(1970, 1, 1), 0, b""),
        Member("2024/03/14/c.jpg", time, 5, b"photo"),
    ]
    # The second limit makes files and archive "larger than 4 GB".
    for limit in (zipfile.ZIP64_LIMIT, 6000):
        monkeypatch.setattr(zipfile, "ZIP64_LIMIT", limit)
        data = b"".join(write_archive(members))
        assert len(data) == archive_size(members)
        with zipfile.ZipFile(BytesIO(data)) as archive:
            assert archive.testzip() is None
            assert archive.namelist() == [member.name for member in members]
            assert archive.read("2024/03/14/größe.jpg") == file.read_bytes()
            assert archive.getinfo("2024/03/14/a.jpg").date_time[:3] == (2024, 3, 14)


def test_shorter_file_breaks_the_download(tmp_path):
    file = tmp_path / "photo"
    file.write_bytes(b"123")
    with pytest.raises(OSError):
        list(write_archive([Member("photo", datetime.now(), 4, file)]))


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
