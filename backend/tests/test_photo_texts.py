"""Title, caption, keywords and copyright that a user wrote."""

import subprocess
import uuid

import pytest

from backend.app import models
from backend.app.imaging import _get_exiftool_cmd
from backend.app.services import export_metadata

from test_image_pipeline import _camera_exif, _jpeg, add_photo  # noqa: F401
from test_photo_dates import _set

URL = "/v1/image-hub/assets:texts"
IN_FILE = {
    "XMP:Title": "Old title",
    "IPTC:Keywords": ["Sea", "Boat"],
    "XMP:Description": "From the file",
}


@pytest.fixture
def change(client):
    async def _change(*photos, **body):
        if photos:
            body["asset_ids"] = [str(photo.id) for photo in photos]
        response = await client.post(URL, json=body)
        assert response.status_code == 200, response.text
        return {item["asset_id"]: item for item in response.json()}

    return _change


async def _texts(client, photo):
    detail = (await client.get(f"/v1/assets/{photo.id}")).json()
    return [detail[name] for name in ("title", "description", "keywords", "copyright")]


async def _found(client, word):
    response = await client.get(
        "/v1/image-hub/assets",
        params={"mode": "all", "filters": f'{{"search": "{word}"}}'},
    )
    assert response.status_code == 200, response.text
    return response.json()["total"]


@pytest.mark.asyncio
async def test_change_search_and_undo(
    client, add_photo, change, TestSessionLocal  # noqa: F811
):
    photo, other = await add_photo(_jpeg()), await add_photo(_jpeg())
    size = {"width": 600, "height": 400}
    await _set(TestSessionLocal, photo, metadata_json=IN_FILE, **size)
    await _set(TestSessionLocal, other, metadata_json={"File:FileType": "JPEG"}, **size)
    assert await _texts(client, photo) == [
        "Old title",
        "From the file",
        ["Sea", "Boat"],
        None,
    ]

    changed = await change(
        photo, other, title=" New\n title ", add_keywords=["sea", "Sylt", "sylt "]
    )
    assert len(changed) == 2
    first = ["New title", "From the file", ["Sea", "Boat", "Sylt"], None]
    assert await _texts(client, photo) == first
    assert await _texts(client, other) == ["New title", None, ["sea", "Sylt"], None]
    assert await _found(client, "sylt") == 2
    assert await _found(client, "old") == 0

    # Nothing is different now, so nothing is changed.
    assert await change(photo, other, title="New title") == {}

    second = await change(photo, remove_keywords=["BOAT"], caption="", copyright="© Me")
    assert await _texts(client, photo) == [
        "New title",
        None,
        ["Sea", "Sylt"],
        "© Me",
    ]
    assert await _found(client, "boat") == 0

    def undo(answer):
        return [
            {"asset_id": id_, "texts": item["previous"]} for id_, item in answer.items()
        ]

    await change(photos=undo(second))
    assert await _texts(client, photo) == first
    await change(photos=undo(changed))
    assert await _texts(client, photo) == [
        "Old title",
        "From the file",
        ["Sea", "Boat"],
        None,
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body",
    [
        {},
        {"asset_ids": [str(uuid.uuid4())]},
        {"title": "Without photos"},
        {"asset_ids": [str(uuid.uuid4())], "title": "x" * 65},
        {"asset_ids": [str(uuid.uuid4())], "keywords": ["x" * 201]},
        {"photos": [{"asset_id": str(uuid.uuid4()), "texts": {}}], "title": "Both"},
    ],
)
async def test_unclear_changes_are_refused(client, body):
    assert (await client.post(URL, json=body)).status_code == 422


@pytest.mark.asyncio
async def test_photos_of_others_stay_the_same(
    client, add_photo, change, TestSessionLocal  # noqa: F811
):
    photo = await add_photo(_jpeg())
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get_one(models.Asset, photo.id)).user_id = other.id
        await db.commit()
    assert await change(photo, title="Mine") == {}
    texts = {"asset_id": str(photo.id), "texts": {"title": "Mine"}}
    assert await change(photos=[texts]) == {}
    async with TestSessionLocal() as db:
        assert (await db.get_one(models.Asset, photo.id)).texts is None


def _tags(path, *names):
    options = ["-s3", "-charset", "iptc=utf8", "-sep", "|"]
    output = subprocess.run(
        [*_get_exiftool_cmd(), *options, *names, str(path)],
        capture_output=True,
        check=True,
    )
    return output.stdout.decode().split()


@pytest.mark.parametrize("copied", [False, True])
def test_exports_contain_the_texts(tmp_path, copied):
    source = tmp_path / "source.jpg"
    source.write_bytes(_jpeg(exif=_camera_exif()))
    subprocess.run(
        [
            *_get_exiftool_cmd(),
            "-overwrite_original",
            "-XMP-dc:Subject=Old",
            "-IPTC:Keywords=Old",
            "-XMP-dc:Title=Stays",
            "-XMP-dc:Description=Goes",
            str(source),
        ],
        check=True,
        capture_output=True,
    )
    path = tmp_path / "export.jpg"
    path.write_bytes(source.read_bytes() if copied else _jpeg())
    texts = {"keywords": ["Köln", "Dom"], "caption": "", "copyright": "©\n-Artist=x"}
    file = export_metadata.ExportedFile(source, path, copied, None, texts)
    export_metadata.write_metadata([file], True)
    assert _tags(path, "-XMP-dc:Subject") == ["Köln|Dom"]
    assert _tags(path, "-IPTC:Keywords") == ["Köln|Dom"]
    assert _tags(path, "-XMP-dc:Title") == ["Stays"]
    assert _tags(path, "-XMP-dc:Description") == []
    # A line break must not start another argument.
    assert _tags(path, "-XMP-dc:Rights") == ["©", "-Artist=x"]
    assert _tags(path, "-IFD0:Artist") == []
