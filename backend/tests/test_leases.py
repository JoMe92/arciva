"""Which work is handed out next when a lot of it waits."""

import uuid

import pytest
from sqlalchemy import delete, select, update

from backend.app import models
from backend.app.services import leases

from test_image_pipeline import USER_ID

PHOTO = models.Asset
KIND = "test"


def _waiting():
    return (
        select(PHOTO.id)
        .where(PHOTO.original_filename.like("waiting-%"))
        .order_by(PHOTO.original_filename)
    )


@pytest.mark.asyncio
async def test_the_next_ones_are_remembered(client, db_session, monkeypatch):
    monkeypatch.setattr(leases, "_NEXT", 3)
    leases._next.clear()

    def photo(name: str) -> models.Asset:
        return PHOTO(
            id=uuid.uuid4(),
            user_id=USER_ID,
            original_filename=f"waiting-{name}",
            mime="image/jpeg",
            size_bytes=1,
            status=models.AssetStatus.READY,
        )

    photos = {name: photo(name) for name in "bcdef"}
    db_session.add_all(photos.values())
    await db_session.commit()
    names = {row.id: name for name, row in photos.items()}

    async def take(helper=None) -> str | None:
        held = await leases.take(db_session, KIND, _waiting, PHOTO.id, helper)
        return names[held.subject_id] if held else None

    assert await take() == "b"
    # Done by somebody else, although it was one of the next.
    await db_session.execute(
        update(PHOTO)
        .where(PHOTO.id == photos["c"].id)
        .values(original_filename="done")
        .execution_options(synchronize_session=False)
    )
    first = photo("a")
    db_session.add(first)
    names[first.id] = "a"
    await db_session.commit()
    assert await take() == "d"
    # Then it looks at all of them again.
    assert await take() == "a"
    assert [await take() for _ in range(3)] == ["e", "f", None]

    await db_session.execute(delete(models.Lease).where(models.Lease.kind == KIND))
    await db_session.execute(delete(PHOTO).where(PHOTO.id.in_(names)))
    await db_session.commit()
    leases._next.clear()
