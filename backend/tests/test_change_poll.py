"""Limits apply to distinct changed photos, including removed links."""

import uuid
from datetime import datetime

import pytest
from sqlalchemy import update

from backend.app import models
from backend.app.services import library as service
from backend.tests.test_hub import _changes, library  # noqa: F401


@pytest.mark.asyncio
async def test_many_changes_of_one_photo_take_one_slot(
    client, library, TestSessionLocal, monkeypatch  # noqa: F811
) -> None:
    monkeypatch.setattr(service, "MAX_CHANGES", 1)
    since = "2021-01-01T00:00:00Z"
    first, second = [
        (await client.post("/v1/projects", json={"title": name})).json()["id"]
        for name in ("One", "Two")
    ]
    photo = await library("shared.jpg", datetime(2024, 1, 1), [first, second])
    changes = await _changes(client, since)
    assert changes["complete"] and changes["ids"] == [str(photo)]
    await library("other.jpg", datetime(2024, 1, 2), [second])
    more = await _changes(client, since)
    assert not more["complete"] and more["ids"] == []

    url = f"/v1/projects/{first}/assets/changes"
    page = (await client.get(url, params={"since": since})).json()
    assert page["complete"] and page["total"] == 1
    assert [item["id"] for item in page["items"]] == [str(photo)]
    async with TestSessionLocal() as db:
        await db.execute(
            update(models.ProjectAsset)
            .where(models.ProjectAsset.project_id == uuid.UUID(first))
            .values(removed_at=datetime(2024, 6, 1))
        )
        await db.commit()
    removed = (await client.get(url, params={"since": since})).json()
    assert removed["complete"] and removed["items"] == [] and removed["total"] == 0
    other = (await client.get(f"/v1/projects/{second}/assets/changes")).json()
    assert other["total"] == 2
