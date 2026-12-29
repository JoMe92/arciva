from unittest.mock import patch
from uuid import UUID, uuid4

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app import models
from backend.app.services.photo_suggestions import (
    PICK_FROM,
    Suggestion,
    load_suggestions,
)


@pytest.mark.asyncio
async def test_opening_a_photo_below_the_pick_threshold_only_reads_its_score(
    db_session: AsyncSession,
) -> None:
    owner, other = uuid4(), uuid4()
    for user in (owner, other):
        db_session.add(
            models.User(id=user, email=f"{user}@example.com", password_hash="x")
        )
    await db_session.flush()

    async def photo(user: UUID, score: int) -> UUID:
        asset = models.Asset(
            user_id=user,
            format="JPEG",
            original_filename="photo.jpg",
            size_bytes=1,
            mime="image/jpeg",
            status=models.AssetStatus.READY,
        )
        db_session.add(asset)
        await db_session.flush()
        db_session.add(
            models.PhotoAnalysis(
                asset_id=asset.id,
                user_id=user,
                status=models.AnalysisStatus.DONE,
                score=score,
            )
        )
        return asset.id

    low = await photo(owner, PICK_FROM - 1)
    high = await photo(owner, PICK_FROM)
    foreign = await photo(other, 100)
    await db_session.flush()

    with patch.object(db_session, "execute", wraps=db_session.execute) as queries:
        found = await load_suggestions(db_session, owner, [low, foreign])
        assert found == {low: Suggestion(4, False, PICK_FROM - 1)}
        assert queries.await_count == 1

    found = await load_suggestions(db_session, owner, [low, high, foreign])
    assert found == {
        low: Suggestion(4, False, PICK_FROM - 1),
        high: Suggestion(5, True, PICK_FROM),
    }
