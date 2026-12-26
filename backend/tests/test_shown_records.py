"""Numbers that open pages ask for every few seconds."""

import uuid
from collections import Counter
from datetime import datetime, timezone

import pytest
import pytest_asyncio
from sqlalchemy import delete, event, select

from backend.app import models
from backend.app.services import photo_analysis, photo_scan, text_service
from backend.app.services.broken_photos import recently_broken

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")
OTHER = uuid.UUID("99999999-1234-5678-1234-567812345678")
NOW = datetime.now(timezone.utc)
Status = models.AssetStatus
State = models.AnalysisStatus

WHOLE = {"technique": 50, "reasons": {"technique": "Sharp."}}
EARLIER = {"technique": 50}


@pytest_asyncio.fixture
async def library(client, TestSessionLocal):
    """Every state of a photo with every state of its records, for two accounts."""
    async with TestSessionLocal() as db:
        await db.execute(delete(models.Asset))
        if not await db.get(models.User, OTHER):
            db.add(models.User(id=OTHER, email="other@example.com", password_hash="-"))
            await db.flush()
        for user, repeat in ((USER, 1), (OTHER, 2)):
            for status in (Status.READY, Status.QUEUED, Status.ERROR) * repeat:
                for trashed_at in (None, NOW):
                    for state in (None, *State):
                        for details in (WHOLE, EARLIER, None):
                            asset = models.Asset(
                                id=uuid.uuid4(),
                                user_id=user,
                                original_filename="photo.jpg",
                                format="JPEG",
                                mime="image/jpeg",
                                size_bytes=1,
                                status=status,
                                trashed_at=trashed_at,
                                completed_at=NOW,
                            )
                            db.add(asset)
                            await db.flush()
                            if state is None:
                                continue
                            db.add(
                                models.PhotoAnalysis(
                                    asset_id=asset.id,
                                    user_id=user,
                                    status=state,
                                    score=50 if state == State.DONE else None,
                                    details=details,
                                )
                            )
                            db.add(
                                models.PhotoScan(
                                    asset_id=asset.id,
                                    user_id=user,
                                    status=state,
                                    with_things=True,
                                    with_people=details == WHOLE,
                                    people_look=photo_scan.PEOPLE_LOOK,
                                )
                            )
        await db.commit()
    yield
    async with TestSessionLocal() as db:
        await db.execute(delete(models.Asset))
        await db.commit()


async def _shown(db, record) -> list:
    """Photo by photo, as nobody could do it in a large library."""
    rows = await db.execute(
        select(models.Asset, record)
        .outerjoin(record, record.asset_id == models.Asset.id)
        .where(models.Asset.user_id == USER, models.Asset.status == Status.READY)
    )
    return [found for _, found in rows]


@pytest.mark.asyncio
async def test_photos_by_the_state_of_their_analysis(library, TestSessionLocal):
    async with TestSessionLocal() as db:
        shown = await _shown(db, models.PhotoAnalysis)
        expected = Counter(found and found.status for found in shown)
        assert await photo_analysis.count_photos(db, USER) == expected
        assert expected[None] and expected[State.DONE] and expected[State.WAITING]
        without_reasons = [
            found
            for found in shown
            if found and found.score and "reasons" not in (found.details or {})
        ]
        assert without_reasons
        counted = await photo_analysis.count_unexplained(db, USER)
        assert counted == len(without_reasons)


@pytest.mark.asyncio
@pytest.mark.parametrize("people", [False, True])
async def test_photos_the_models_looked_at(library, TestSessionLocal, people):
    settings = photo_scan.ScanSettings(things=True, people=people)
    async with TestSessionLocal() as db:
        shown = await _shown(db, models.PhotoScan)
        counts = await photo_scan.count_photos(db, USER, settings)
    states = Counter(found and found.status for found in shown)
    done = [
        found
        for found in shown
        if found and found.status == State.DONE and found.with_people >= people
    ]
    assert counts.done == len(done) > 0
    assert counts.waiting == states[State.WAITING]
    assert counts.failed == states[State.FAILED]
    assert sum(counts) == len(shown)


@pytest.mark.asyncio
async def test_one_answer_has_all_that_changes(
    client, library, TestSessionLocal, monkeypatch
):
    monkeypatch.setattr(text_service, "server_key", lambda: None)
    async with TestSessionLocal() as db:
        await photo_analysis.save_settings(
            db, USER, photo_analysis.AnalysisSettings(enabled=True)
        )
        await db.commit()
    try:
        changes = (await client.get("/v1/image-hub/changes")).json()
        assert changes["import_state"] == (await client.get("/v1/processing")).json()
        assert changes["ai"] == (await client.get("/v1/ai")).json()
        assert changes["ai"]["done"] == 3
    finally:
        async with TestSessionLocal() as db:
            await photo_analysis.save_settings(
                db, USER, photo_analysis.AnalysisSettings()
            )
            await db.commit()
    # Without the assistant, nobody has to ask it whether it answers.
    assert (await client.get("/v1/image-hub/changes")).json()["ai"] is None


async def _ways(engine, query) -> list[str]:
    """How SQLite finds the answers to all questions of `query`."""
    asked = []

    def note(_conn, _cursor, statement, parameters, _context, _many):
        asked.append((statement, parameters))

    event.listen(engine.sync_engine, "before_cursor_execute", note)
    try:
        await query
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", note)
    async with engine.connect() as conn:
        return [
            row.detail
            for statement, parameters in asked
            for row in await conn.exec_driver_sql(
                f"EXPLAIN QUERY PLAN {statement}", parameters
            )
        ]


@pytest.mark.asyncio
async def test_open_pages_do_not_read_the_whole_library(
    client, test_engine, TestSessionLocal
):
    """Also without statistics, which a new library does not have."""
    if test_engine.dialect.name != "sqlite":
        pytest.skip("Only SQLite needs help to choose an index")
    async with TestSessionLocal() as db:
        questions = {
            "broken": recently_broken(db, USER),
            "unexplained": photo_analysis.count_unexplained(db, USER),
            "states": photo_analysis.count_photos(db, USER),
        }
        ways = {
            name: "\n".join(await _ways(test_engine, question))
            for name, question in questions.items()
        }
    assert "ix_assets_broken" in ways["broken"]
    assert "ix_photo_analyses_unexplained" in ways["unexplained"]
    assert "COVERING INDEX ix_photo_analyses_state" in ways["states"]
    assert "SCAN" not in "\n".join(ways.values())
