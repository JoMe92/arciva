"""A project as one file, and a new project made of it."""

import json
import os
import uuid
import zipfile
from contextlib import contextmanager
from datetime import datetime, timezone
from io import BytesIO

import pytest
import pytest_asyncio
from sqlalchemy import event, func, select

from backend.app import models, security
from backend.app.services import jobs, project_backup
from backend.app.services.photo_suggestions import rating_basis
from backend.app.services.turning import turn_edits
from backend.app.storage import PosixStorage

from test_image_pipeline import USER_ID, _jpeg, add_photo  # noqa: F401
from test_layers import _layer, _left_half, _upload

RECT = {"x": 0.1, "y": 0.2, "width": 0.5, "height": 0.25}


@pytest.fixture(autouse=True)
def queued(monkeypatch):
    """What was handed to the worker."""
    sent = []

    async def enqueue(function, *args):
        sent.append((function, *args))

    monkeypatch.setattr(jobs, "enqueue", enqueue)
    return sent


@pytest_asyncio.fixture
async def second_account(app, TestSessionLocal):
    user_id = uuid.uuid4()
    async with TestSessionLocal() as db:
        db.add(
            models.User(id=user_id, email=f"{user_id}@example.com", password_hash="x")
        )
        await db.commit()

    @contextmanager
    def use():
        async def current():
            return models.User(id=user_id, email="second@example.com")

        app.dependency_overrides[security.get_current_user] = current
        try:
            yield user_id
        finally:
            del app.dependency_overrides[security.get_current_user]

    return use


@pytest_asyncio.fixture
async def project(client, add_photo, TestSessionLocal):  # noqa: F811
    """Two photos in a stack, one of them with edits, a mask and a version."""
    first = await add_photo(_jpeg(color=(1, 2, 3)), "größe.jpg")
    second = await add_photo(_jpeg(color=(4, 5, 6)), "b.jpg")
    base = f"/v1/projects/{add_photo.project_id}"
    details = {"title": "Norway / 2026", "client": "Kari", "tags": ["fjord"]}
    assert (await client.patch(base, json=details)).status_code == 200
    mask = (await _upload(client, first, _left_half())).json()["name"]
    edits = {
        "crop": {"rotation": 3, "rect": RECT},
        "layers": [_layer({"type": "image", "image": mask})],
    }
    saved = await client.patch(f"{base}/assets/{first.id}/quick-fix", json=edits)
    assert saved.status_code == 200, saved.text
    version = {"name": "Mono", "adjustments": {"color": {"saturation": -1}}}
    url = f"{base}/assets/{first.id}/versions"
    assert (await client.put(url, json=version)).status_code == 200
    async with TestSessionLocal() as db:
        for asset in (first, second):
            link = await db.scalar(
                select(models.ProjectAsset).where(
                    models.ProjectAsset.asset_id == asset.id
                )
            )
            link.stack_id = second.id
            state = await db.scalar(
                select(models.MetadataState).where(
                    models.MetadataState.link_id == link.id
                )
            )
            if asset is first:
                state.rating, state.picked = 4, True
                state.rating_basis = rating_basis("assistant", 4, "Strong shapes")
                state.color_label = models.ColorLabel.GREEN
        photo = await db.get(models.Asset, first.id)
        photo.texts = {"title": "Fjord", "caption": ""}
        photo.place = {"latitude": 61.5, "longitude": 7.25}
        photo.turn = 1
        for path, exported in (("2026/RAW", False), ("2026/Export", True)):
            db.add(
                models.AssetFolder(
                    asset_id=first.id,
                    user_id=photo.user_id,
                    path=path,
                    exported=exported,
                )
            )
        await db.commit()
    return base, first, second, mask


async def _download(client, base):
    response = await client.get(f"{base}/backup.zip")
    assert response.status_code == 200, response.text
    return response


async def _restore(client, data):
    return await client.post(
        "/v1/projects/backups",
        content=data,
        headers={"Content-Type": "application/zip"},
    )


async def _photos(db, project_id):
    rows = await db.execute(
        select(models.ProjectAsset, models.Asset, models.MetadataState)
        .join(models.Asset, models.Asset.id == models.ProjectAsset.asset_id)
        .join(
            models.MetadataState,
            models.MetadataState.link_id == models.ProjectAsset.id,
        )
        .where(models.ProjectAsset.project_id == uuid.UUID(project_id))
    )
    return {
        asset.original_filename: (link, asset, state) for link, asset, state in rows
    }


async def _counts(db):
    tables = (models.Project, models.Asset, models.ProjectAsset, models.MetadataState)
    return [await db.scalar(select(func.count()).select_from(t)) for t in tables]


@pytest.mark.asyncio
async def test_moves_to_another_account(
    client, project, second_account, queued, TestSessionLocal
):
    base, first, second, mask = project
    response = await _download(client, base)
    name = response.headers["content-disposition"]
    assert "Norway - 2026-" in name and name.endswith('.arciva.zip"')
    with zipfile.ZipFile(BytesIO(response.content)) as archive:
        assert archive.testzip() is None
        assert archive.namelist()[0] == "project.json"

    storage = PosixStorage.from_env()
    with second_account() as user_id:
        restored = await _restore(client, response.content)
        assert restored.status_code == 201, restored.text
        body = restored.json()
        assert (await client.get(f"/v1/projects/{body['id']}")).status_code == 200
        # The backup of somebody else's project is not offered.
        assert (await client.get(f"{base}/backup.zip")).status_code == 404
    assert body["title"] == "Norway / 2026" and body["client"] == "Kari"
    assert body["tags"] == ["fjord"] and body["asset_count"] == 2

    async with TestSessionLocal() as db:
        photos = await _photos(db, body["id"])
        link, asset, state = photos["größe.jpg"]
        other_link, other, other_state = photos["b.jpg"]
        assert asset.user_id == link.user_id == user_id
        assert asset.id != first.id and asset.status == models.AssetStatus.QUEUED
        assert asset.texts == {"title": "Fjord", "caption": ""}
        assert asset.place == {"latitude": 61.5, "longitude": 7.25}
        assert asset.turn == 1
        folders = await db.scalars(
            select(models.AssetFolder)
            .where(models.AssetFolder.asset_id == asset.id)
            .order_by(models.AssetFolder.path)
        )
        assert [(f.user_id, f.path, f.exported) for f in folders] == [
            (user_id, "2026/Export", True),
            (user_id, "2026/RAW", False),
        ]
        assert (state.rating, state.picked) == (4, True)
        assert state.rating_basis["reason"] == "Strong shapes"
        assert state.color_label == models.ColorLabel.GREEN
        assert state.edits["quick_fix"]["crop"]["rect"] == RECT
        assert state.edits["quick_fix"]["layers"][0]["mask"][0]["image"] == mask
        assert link.stack_id == other_link.stack_id == other.id
        assert other_state.rating == 0 and other_state.edits is None
        version = await db.scalar(
            select(models.EditVersion).where(models.EditVersion.link_id == link.id)
        )
        assert version.name == "Mono"
        assert version.edits["quick_fix"]["color"]["saturation"] == -1
    assert (storage.edit_images(asset.id) / f"{mask}.png").is_file()
    for new, data in ((asset, _jpeg(color=(1, 2, 3))), (other, _jpeg(color=(4, 5, 6)))):
        assert storage.temp_path_for(str(new.id)).read_bytes() == data
    assert set(queued) == {("ingest_asset", str(a.id)) for a in (asset, other)}
    assert not list(storage.uploads.glob("*.backup"))


@pytest.mark.asyncio
async def test_source_and_kind_move_too(
    client, project, second_account, TestSessionLocal
):
    base, first, second, _ = project
    values = {"source": "phone", "kind": "document", "kind_by": "user", "keep": True}
    async with TestSessionLocal() as db:
        for photo, new in ((first, values), (second, {"source": "not-phone"})):
            asset = await db.get(models.Asset, photo.id)
            for name, value in new.items():
                setattr(asset, name, value)
        await db.commit()
    data = (await _download(client, base)).content

    async def moved(content):
        with second_account():
            answer = await _restore(client, content)
        assert answer.status_code == 201, answer.text
        async with TestSessionLocal() as db:
            photos = await _photos(db, answer.json()["id"])
        return [
            tuple(getattr(photos[name][1], value) for value in values)
            for name in ("größe.jpg", "b.jpg")
        ]

    def as_before(manifest):
        for photo in manifest["photos"]:
            for name in values:
                del photo[name]

    both = [("phone", "document", "user", True), ("not-phone", None, None, None)]
    assert await moved(data) == both
    # The photos are there by now, and keep what they have.
    assert await moved(_changed(data, as_before)) == both


@pytest.mark.asyncio
@pytest.mark.parametrize("has_phone", [False, True])
async def test_backups_of_earlier_versions_have_no_source(
    client, project, second_account, TestSessionLocal, has_phone
):
    def as_before(manifest):
        for photo in manifest["photos"]:
            for name in ("source", "kind", "kind_by", "keep", "needs_consent"):
                del photo[name]

    data = _changed((await _download(client, project[0])).content, as_before)
    with second_account():
        if has_phone:
            answer = await client.put("/v1/ai/phone", json={"consent": "no"})
            assert answer.status_code in (200, 204), answer.text
        answer = await _restore(client, data)
    assert answer.status_code == 201, answer.text
    # Nobody can tell where they come from, also if this account has no phone.
    async with TestSessionLocal() as db:
        for _, asset, _ in (await _photos(db, answer.json()["id"])).values():
            assert (asset.source, asset.kind, asset.kind_by) == ("unknown", None, None)


@pytest.mark.asyncio
async def test_uses_photos_that_are_already_there(
    client, project, queued, TestSessionLocal
):
    data = (await _download(client, project[0])).content
    once = (await _restore(client, data)).json()
    async with TestSessionLocal() as db:
        imported = (await _photos(db, once["id"]))["größe.jpg"][1]
        # Turned after the backup was made.
        imported.turn = 2
        storage = PosixStorage.from_env()
        for _, asset, _ in (await _photos(db, once["id"])).values():
            path = storage.original_path_for(asset.sha256, ".jpg")
            storage.move_to_originals(storage.temp_path_for(str(asset.id)), path)
            asset.storage_uri = storage.storage_key_for(path)
            asset.status = models.AssetStatus.READY
        await db.commit()
        before = await _counts(db)
    queued.clear()

    again = await _restore(client, data)
    assert again.status_code == 201, again.text
    async with TestSessionLocal() as db:
        after = await _counts(db)
        assert [b - a for a, b in zip(before, after)] == [1, 0, 2, 2]
        link, asset, state = (await _photos(db, again.json()["id"]))["größe.jpg"]
        assert asset.id == imported.id and asset.turn == 2
        assert asset.reference_count == 2
        kept = {"quick_fix": {"crop": {"rotation": 3.0, "rect": RECT}}}
        assert state.edits["quick_fix"]["crop"]["rect"] == pytest.approx(
            turn_edits(kept, 1)["quick_fix"]["crop"]["rect"]
        )
    assert queued == []
    assert not [p for p in storage.uploads.iterdir() if p.suffix == ".backup"]


@pytest.mark.asyncio
async def test_restore_counts_references_in_groups(
    client,
    add_photo,  # noqa: F811
    second_account,
    TestSessionLocal,
    test_engine,
    monkeypatch,
):
    for i in range(5):
        await add_photo(_jpeg(color=(i * 40, 10, 20)), f"{i}.jpg")
    data = (await _download(client, f"/v1/projects/{add_photo.project_id}")).content
    counts = []

    def note(conn, cursor, statement, *_):
        if "count(" in statement and "FROM project_assets" in statement:
            counts.append(statement)

    async def restore_counting_queries():
        counts.clear()
        event.listen(test_engine.sync_engine, "before_cursor_execute", note)
        try:
            restored = await _restore(client, data)
        finally:
            event.remove(test_engine.sync_engine, "before_cursor_execute", note)
        assert restored.status_code == 201, restored.text
        return restored.json()["id"]

    with second_account():
        first = await restore_counting_queries()
        assert len(counts) == 1
        async with TestSessionLocal() as db:
            photos = await _photos(db, first)
            assert all(asset.reference_count == 1 for _, asset, _ in photos.values())
            photos["0.jpg"][0].removed_at = datetime.now(timezone.utc)
            # Even a stray link in the other account must not count.
            db.add(
                models.ProjectAsset(
                    user_id=USER_ID,
                    project_id=add_photo.project_id,
                    asset_id=photos["1.jpg"][1].id,
                )
            )
            await db.commit()

        monkeypatch.setattr(project_backup, "_REFERENCE_BATCH", 2)
        again = await restore_counting_queries()
        assert len(counts) == 3
        async with TestSessionLocal() as db:
            restored = await _photos(db, again)
            assert {a.id for _, a, _ in restored.values()} == {
                a.id for _, a, _ in photos.values()
            }
            refs = [restored[f"{i}.jpg"][1].reference_count for i in range(5)]
            assert refs == [1, 2, 2, 2, 2]


def _changed(data, change=None, compression=zipfile.ZIP_STORED, skip=()):
    target = BytesIO()
    with zipfile.ZipFile(BytesIO(data)) as old:
        with zipfile.ZipFile(target, "w", compression) as new:
            for name in old.namelist():
                if name.startswith(tuple(skip) or ("-",)):
                    continue
                content = old.read(name)
                if name == "project.json" and change:
                    manifest = json.loads(content)
                    change(manifest)
                    content = json.dumps(manifest).encode()
                new.writestr(name, content)
    return target.getvalue()


@pytest.mark.asyncio
async def test_refuses_other_files_and_leaves_nothing(
    client, project, second_account, queued, TestSessionLocal
):
    data = (await _download(client, project[0])).content
    broken = bytearray(data)
    broken[data.index(b"\xff\xd8\xff") + 200] ^= 0xFF

    def twice(manifest):
        manifest["photos"][1]["file"] = manifest["photos"][0]["file"]

    def many_times(manifest):
        photo = manifest["photos"][0]
        manifest["photos"] = [{**photo, "id": str(uuid.uuid4())} for _ in range(50)]

    def outside(manifest):
        manifest["photos"][0]["file"] = "../../etc/passwd"

    wrong = {
        "no zip": b"photos",
        "empty": b"",
        "cut off": data[: len(data) // 2],
        "a changed byte": bytes(broken),
        "another zip": _changed(data, skip=["project.json"]),
        "packed again": _changed(data, compression=zipfile.ZIP_DEFLATED),
        "newer": _changed(data, lambda m: m.update(version=2)),
        "other format": _changed(data, lambda m: m.update(format="x")),
        "wrong rating": _changed(data, lambda m: m["photos"][0].update(rating=9)),
        "wrong source": _changed(data, lambda m: m["photos"][0].update(source="tv")),
        "wrong kind": _changed(data, lambda m: m["photos"][0].update(kind="x" * 99)),
        "wrong judge": _changed(data, lambda m: m["photos"][0].update(kind_by="me")),
        "photo missing": _changed(data, skip=["photos/00002"]),
        "same photo twice": _changed(data, twice),
        "one photo many times": _changed(data, many_times),
        "path": _changed(data, outside),
    }
    storage = PosixStorage.from_env()
    files = set(storage.root.rglob("*"))
    async with TestSessionLocal() as db:
        before = await _counts(db)
    with second_account():
        for reason, content in wrong.items():
            response = await _restore(client, content)
            assert response.status_code == 422, (reason, response.text)
            assert response.json()["detail"], reason
    async with TestSessionLocal() as db:
        assert await _counts(db) == before
    assert set(storage.root.rglob("*")) == files
    assert queued == []


@pytest.mark.asyncio
async def test_refuses_too_many_files(client, project, second_account, monkeypatch):
    """The list of files is read at once, so it could fill the memory."""
    data = (await _download(client, project[0])).content
    target = BytesIO(data)
    with zipfile.ZipFile(target, "a") as archive:
        for number in range(2000):
            archive.writestr(f"x/{number}", b"")
    monkeypatch.setattr(project_backup, "MAX_DIRECTORY_BYTES", 64 * 1024)
    with second_account():
        assert (await _restore(client, data)).status_code == 201
        response = await _restore(client, target.getvalue())
        assert response.status_code == 422, response.text
        assert "too many files" in response.json()["detail"]


@pytest.mark.asyncio
async def test_restores_long_texts_of_earlier_versions(client, project, second_account):
    data = (await _download(client, project[0])).content
    with second_account():
        for title, restored in (("T" * 900, "T" * 200), (" \n ", "Project")):
            texts = {"title": title, "client": "C" * 900, "note": "N" * 90_000}
            answer = await _restore(
                client, _changed(data, lambda m: m["project"].update(texts))
            )
            assert answer.status_code == 201, answer.text
            assert answer.json()["title"] == restored
            assert len(answer.json()["note"]) == 10_000


@pytest.mark.asyncio
async def test_reads_backups_of_earlier_versions(client, project, second_account):
    """They had a setting for pairs, which now belongs to the account."""

    def earlier(manifest):
        manifest["project"]["stack_pairs_enabled"] = True
        for photo in manifest["photos"]:
            del photo["folders"]

    data = _changed((await _download(client, project[0])).content, earlier)
    with second_account():
        restored = await _restore(client, data)
        assert restored.status_code == 201, restored.text
        assert restored.json()["stack_pairs_enabled"] is False


@pytest.mark.asyncio
async def test_limits(client, project, second_account, monkeypatch, test_settings):
    data = (await _download(client, project[0])).content
    with second_account():
        monkeypatch.setattr(test_settings, "max_upload_mb", 0)
        response = await _restore(client, data)
        assert response.status_code == 422 and "MAX_UPLOAD_MB" in response.text

    from backend.app.routers import project_backups

    class Full:
        free = 10

    monkeypatch.setattr(project_backups.shutil, "disk_usage", lambda path: Full)
    assert (await _restore(client, data)).status_code == 507


@pytest.mark.asyncio
async def test_no_backup_without_all_files(client, project, TestSessionLocal):
    base, first, *_ = project
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, first.id)
        PosixStorage.from_env().path_from_key(asset.storage_uri).unlink()
    response = await client.get(f"{base}/backup.zip")
    assert response.status_code == 409
    assert "größe.jpg" in response.json()["detail"]


@pytest.mark.asyncio
async def test_deletes_files_of_a_stopped_server(add_photo, TestSessionLocal):  # noqa
    known = await add_photo(_jpeg(), "a.jpg")
    uploads = PosixStorage.from_env().uploads
    old = [uploads / f"{uuid.uuid4()}{end}" for end in (".backup", ".upload")]
    kept = [
        uploads / f"{uuid.uuid4()}.backup",
        uploads / f"{uuid.uuid4()}.upload",
        uploads / f"{known.id}.upload",
    ]
    for path in (*old, *kept):
        path.write_bytes(b"x")
    for path in (*old, kept[-1]):
        os.utime(path, (0, 0))
    async with TestSessionLocal() as db:
        await project_backup.delete_lost_files(db, PosixStorage.from_env())
    assert not any(path.exists() for path in old)
    assert all(path.exists() for path in kept)
