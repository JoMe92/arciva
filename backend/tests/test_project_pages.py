"""Visible projects, their photo counts and the order of automatic covers."""

from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest

from backend.app import models
from backend.app.services import unfinished_uploads

USER = UUID("12345678-1234-5678-1234-567812345678")
ADDED = datetime(2023, 5, 1, tzinfo=timezone.utc)


def _photo(index: int, owner: UUID = USER) -> models.Asset:
    return models.Asset(
        id=uuid4(),
        user_id=owner,
        original_filename=f"{index}.jpg",
        mime="image/jpeg",
        size_bytes=1,
        status=models.AssetStatus.READY,
        created_at=ADDED,
    )


@pytest.mark.asyncio
async def test_pages_use_the_last_visible_link_and_break_ties(
    client, db_session
) -> None:
    other = uuid4()
    db_session.add(
        models.User(id=other, email=f"{other}@example.com", password_hash="-")
    )
    await db_session.flush()
    a, b = sorted([uuid4(), uuid4()])
    newest, empty, foreign = uuid4(), uuid4(), uuid4()
    for i, project in enumerate([a, b, newest, empty, foreign]):
        db_session.add(
            models.Project(
                id=project,
                user_id=other if project == foreign else USER,
                title=f"Journey {i}",
            )
        )
    first, last, theirs = _photo(1), _photo(2), _photo(3, other)
    db_session.add_all([first, last, theirs])
    await db_session.flush()
    for project, photo, days, removed in (
        (a, first, 1, False),
        (a, last, 3, True),
        (b, first, 1, False),
        (newest, first, 0, False),
        (newest, last, 2, False),
        (empty, first, 4, True),
        (foreign, theirs, 5, False),
        # Neither an incorrect link to their project nor one of theirs
        # to ours should expose a title or move a project up the page.
        (foreign, first, 6, False),
        (b, theirs, 7, False),
    ):
        db_session.add(
            models.ProjectAsset(
                project_id=project,
                asset_id=photo.id,
                user_id=photo.user_id,
                added_at=ADDED + timedelta(days=days),
                removed_at=ADDED + timedelta(days=8) if removed else None,
            )
        )
    await db_session.commit()

    async def page(cursor: int, query: str = "journey") -> dict:
        response = await client.get(
            "/v1/image-hub/projects",
            params={"limit": 2, "cursor": cursor, "query": query},
        )
        assert response.status_code == 200
        return response.json()

    head, tail = await page(0), await page(2)
    assert head["next_cursor"] == "2" and tail["next_cursor"] is None
    rows = head["projects"] + tail["projects"]
    assert [(UUID(r["project_id"]), r["asset_count"]) for r in rows] == [
        (newest, 2),
        (a, 1),
        (b, 1),
    ]
    assert (await page(3)) == {"projects": [], "next_cursor": None}
    assert (await page(0, "Journey 1")) == tail


@pytest.mark.asyncio
async def test_busy_and_duplicate_uploads_count_once(
    client, db_session, monkeypatch
) -> None:
    project = models.Project(id=uuid4(), user_id=USER, title="Files")
    original, duplicate, busy, abandoned = [_photo(i) for i in range(4)]
    uploading = [duplicate, busy, abandoned]
    for photo in uploading:
        photo.status = models.AssetStatus.UPLOADING
    db_session.add_all([project, original, *uploading])
    await db_session.flush()
    for photo in [original, *uploading]:
        db_session.add(
            models.ProjectAsset(user_id=USER, project_id=project.id, asset_id=photo.id)
        )
    for photo in uploading:
        db_session.add(
            models.Upload(
                asset_id=photo.id,
                token_hash="-",
                arriving_until=ADDED,
                duplicate_id=original.id if photo is duplicate else None,
            )
        )
    await db_session.commit()

    monkeypatch.setitem(unfinished_uploads.writers, busy.id, object())
    path = f"/v1/projects/{project.id}"
    assert (await client.get(path)).json()["asset_count"] == 2
    assert (await client.patch(path, json={"note": "ok"})).json()["asset_count"] == 2
    # In the open list the missing file keeps its place.
    assert (await client.get(f"{path}/assets/changes")).json()["total"] == 3
    monkeypatch.delitem(unfinished_uploads.writers, busy.id)
    assert (await client.get(path)).json()["asset_count"] == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("picks", [1, 160])
async def test_detail_keeps_the_newest_picks_first(
    client, db_session, picks: int
) -> None:
    project = models.Project(id=uuid4(), user_id=USER, title="Covers")
    photos = [_photo(i) for i in range(picks + 2)]
    db_session.add_all([project, *photos])
    await db_session.flush()
    links = [
        models.ProjectAsset(
            user_id=USER,
            project_id=project.id,
            asset_id=photo.id,
            added_at=ADDED + timedelta(minutes=i),
        )
        for i, photo in enumerate(photos)
    ]
    db_session.add_all(links)
    await db_session.flush()
    db_session.add_all(
        models.MetadataState(link_id=link.id, picked=True, rejected=i == picks)
        for i, link in enumerate(links[:-1])
    )
    await db_session.commit()

    result = (await client.get(f"/v1/projects/{project.id}")).json()
    expected = [*reversed(photos[:picks]), photos[-1]][:36]
    assert [row["asset_id"] for row in result["preview_images"]] == [
        str(photo.id) for photo in expected
    ]
