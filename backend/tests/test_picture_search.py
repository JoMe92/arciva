"""Photos found by what they look like. The model is replaced, as it is large."""

from datetime import datetime, timezone

import numpy as np
import pytest
from sqlalchemy import select

from backend.app import models
from backend.app.services import (
    assistants,
    photo_scan,
    photo_search,
    picture_search,
    recognition_models,
)

from test_image_pipeline import USER_ID, add_photo  # noqa: F401
from test_photo_analysis import (  # noqa: F401
    _analyzed,
    analysis,
    claude,
    switched_on,
)
from test_things import _switch, _towards, as_other, scan, seen  # noqa: F401

SEARCH = "/v1/ai/search"


@pytest.fixture
def words(monkeypatch):
    """The model for words. Notes what it reads."""
    read: list[str] = []

    def describe_words(text: str) -> np.ndarray:
        read.append(text)
        return _towards(0, 1, 1, 768)

    monkeypatch.setattr(recognition_models, "describe_words", describe_words)
    monkeypatch.setattr(recognition_models, "can_read_words", lambda: True)
    return read


async def _search(client, question, **options):
    response = await client.post(SEARCH, json={"question": question, **options})
    assert response.status_code == 200, response.text
    return response.json()


async def _shown_as(scan, closeness, name, **values):  # noqa: F811
    """A photo as close to every question as this."""
    return await scan(look=closeness, name=name, **values)


@pytest.mark.asyncio
async def test_photos_without_description_are_found(
    client, scan, words, add_photo  # noqa: F811
):
    await _switch(client)
    close = await _shown_as(scan, 0.16, "close.jpg")
    best = await _shown_as(scan, 0.2, "best.jpg")
    await _shown_as(scan, 0.02, "other.jpg")

    state = (await client.get("/v1/ai")).json()
    project = str(add_photo.project_id)
    answer = await _search(client, "red bicycle", project_id=project)

    assert (state["can_search"], state["searches_by_itself"]) == (True, True)
    assert answer["photos"] == [str(best.id), str(close.id)]
    assert (answer["missed"], answer["problem"]) == (0, None)
    assert words == ["red bicycle"]


@pytest.mark.asyncio
async def test_nothing_fits(client, scan, words):  # noqa: F811
    await _switch(client)
    await _shown_as(scan, 0.03, "other.jpg")

    assert (await _search(client, "spaceship"))["photos"] == []


@pytest.mark.asyncio
async def test_off_without_recognition_and_ai(client, scan, words):  # noqa: F811
    await _switch(client)
    await _shown_as(scan, 0.2, "best.jpg")
    await _switch(client, things=False)

    assert (await client.get("/v1/ai")).json()["can_search"] is False
    response = await client.post(SEARCH, json={"question": "red bicycle"})
    assert response.status_code == 409


@pytest.mark.asyncio
async def test_the_files_are_not_loaded_during_a_search(
    client, scan, words, monkeypatch  # noqa: F811
):
    await _switch(client)
    await _shown_as(scan, 0.2, "best.jpg")
    monkeypatch.setattr(recognition_models, "can_read_words", lambda: False)

    response = await client.post(SEARCH, json={"question": "red bicycle"})

    assert response.status_code == 409
    assert words == []


@pytest.mark.asyncio
async def test_photos_of_another_account_stay_hidden(
    client, scan, words, as_other  # noqa: F811
):
    await _switch(client)
    photo = await _shown_as(scan, 0.2, "best.jpg")
    as_other()

    response = await client.post(SEARCH, json={"question": "red bicycle"})
    alike = await client.get(f"/v1/assets/{photo.id}/alike")

    assert response.status_code == 409
    assert alike.status_code == 404


@pytest.mark.asyncio
async def test_the_settings_say_whether_the_look_is_compared(
    client, claude, scan, words, as_other, monkeypatch  # noqa: F811
):
    async def look():
        return (await client.get("/v1/ai/search/settings")).json()["look"]

    assert await look() == "off"
    await _switch(client)
    assert await look() == "waiting"
    await _shown_as(scan, 0.2, "best.jpg")
    assert await look() == "on"
    monkeypatch.setattr(recognition_models, "can_read_words", lambda: False)
    assert await look() == "waiting"

    monkeypatch.setattr(recognition_models, "can_read_words", lambda: True)
    as_other()
    assert await look() == "off"
    # The photos of the first account do not count for the second.
    await _switch(client)
    assert await look() == "waiting"
    # The fixture only clears the first account, and later tests look at all of them.
    await _switch(client, things=False)


@pytest.mark.asyncio
async def test_a_date_limits_the_photos(client, scan, words):  # noqa: F811
    await _switch(client)
    old = await _shown_as(
        scan, 0.2, "old.jpg", taken_at=datetime(2023, 6, 5, tzinfo=timezone.utc)
    )
    new = await _shown_as(
        scan, 0.16, "new.jpg", taken_at=datetime(2024, 6, 5, tzinfo=timezone.utc)
    )

    answer = await _search(client, "Fahrrad im Juni 2024")
    everything = await _search(client, "Fahrrad im Juni 2024", without=["date"])
    dates_only = await _search(client, "photos from June 2024")

    assert answer["photos"] == [str(new.id)]
    assert answer["conditions"] == [{"id": "date", "label": "June 2024"}]
    assert everything["photos"] == [str(old.id), str(new.id)]
    assert str(new.id) in dates_only["photos"]
    assert str(old.id) not in dates_only["photos"]
    # A date alone needs no model.
    assert words == ["Fahrrad", "Fahrrad im Juni 2024"]


@pytest.mark.asyncio
async def test_a_name_is_a_condition_and_goes_nowhere(
    client, scan, words, TestSessionLocal  # noqa: F811
):
    await _switch(client)
    with_her = await _shown_as(scan, 0.16, "beach.jpg")
    named = await _shown_as(scan, 0.2, "named.jpg", search_terms="x\nmirabella 1")
    await _shown_as(scan, 0.2, "nobody.jpg", search_terms="x\nmirabellas 1")
    async with TestSessionLocal() as db:
        subject = models.Subject(user_id=USER_ID, kind="person", name="Mirabella")
        db.add(subject)
        await db.flush()
        thing = models.PhotoThing(
            asset_id=with_her.id,
            user_id=USER_ID,
            kind="person",
            box=[0, 0, 1, 1],
            subject_id=subject.id,
        )
        db.add(thing)
        await db.commit()

    answer = await _search(client, "Mirabella am Strand")

    assert answer["photos"] == [str(named.id), str(with_her.id)]
    assert answer["conditions"] == [{"id": "who:mirabella", "label": "Mirabella"}]
    assert words == ["am Strand"]


@pytest.mark.asyncio
async def test_stars_are_a_condition(
    client, scan, words, TestSessionLocal  # noqa: F811
):
    await _switch(client)
    rated = await _shown_as(scan, 0.16, "rated.jpg")
    await _shown_as(scan, 0.2, "plain.jpg")
    async with TestSessionLocal() as db:
        link = await db.scalar(
            select(models.ProjectAsset).where(models.ProjectAsset.asset_id == rated.id)
        )
        state = await db.scalar(
            select(models.MetadataState).where(models.MetadataState.link_id == link.id)
        )
        state.rating = 4
        await db.commit()

    answer = await _search(client, "bicycle with 4 stars")

    assert answer["photos"] == [str(rated.id)]


@pytest.mark.asyncio
async def test_the_ai_chooses_and_the_rest_follows(
    client, scan, words, switched_on, add_photo, db_session, monkeypatch  # noqa: F811
):
    await _switch(client)
    described = await _shown_as(scan, 0.1, "described.jpg")
    rejected = await _shown_as(scan, 0.2, "rejected.jpg")
    unknown = await _shown_as(scan, 0.18, "unknown.jpg")
    await _analyzed(db_session, described.id, 50, "Waves and sand.")
    await _analyzed(db_session, rejected.id, 50, "Houses.")

    async def ask(_user_id, *, text, **_):
        lines = text.splitlines()
        return {"photos": [int(x.split(".")[0]) for x in lines if "Waves" in x]}

    monkeypatch.setattr(assistants, "ask", ask)
    project = str(add_photo.project_id)

    answer = await _search(client, "Urlaub am Meer", project_id=project)
    assert answer["photos"] == [str(described.id), str(unknown.id)]
    # The model for pictures would show exactly what is not wanted.
    answer = await _search(client, "Urlaub ohne Meer", project_id=project)
    assert answer["photos"] == [str(described.id)]


@pytest.mark.asyncio
async def test_the_look_answers_while_the_ai_cannot(
    client, scan, words, switched_on, add_photo, db_session, monkeypatch  # noqa: F811
):
    await _switch(client)
    photo = await _shown_as(scan, 0.2, "described.jpg")
    await _analyzed(db_session, photo.id, 50, "Waves and sand.")

    async def ask(*_, **__):
        raise assistants.LimitReached("The limit is reached.")

    monkeypatch.setattr(assistants, "ask", ask)

    project = str(add_photo.project_id)
    answer = await _search(client, "Urlaub am Meer", project_id=project)

    assert answer["photos"] == [str(photo.id)]
    assert answer["problem"] == "The limit is reached."


@pytest.mark.asyncio
async def test_photos_that_look_alike(client, scan, words):  # noqa: F811
    await _switch(client)
    photo = await _shown_as(scan, 1, "photo.jpg")
    close = await _shown_as(scan, 0.9, "close.jpg")
    await _shown_as(scan, 0.3, "far.jpg")

    answer = await client.get(f"/v1/assets/{photo.id}/alike")

    assert answer.json() == {"photos": [str(photo.id), str(close.id)]}


@pytest.mark.asyncio
async def test_not_looked_at_yet(client, add_photo, scan):  # noqa: F811
    photo = await add_photo(b"no picture", "new.jpg")

    assert (await client.get(f"/v1/assets/{photo.id}/alike")).status_code == 409


@pytest.mark.asyncio
async def test_the_files_come_before_the_first_search(
    client, scan, monkeypatch  # noqa: F811
):
    loaded = []
    monkeypatch.setattr(recognition_models, "load_word_files", lambda: loaded.append(1))
    monkeypatch.setattr(photo_scan, "_words_due", 0)

    await photo_scan._prepare_searches()
    assert loaded == []
    await _switch(client)
    await photo_scan._prepare_searches()
    await photo_scan._prepare_searches()
    assert loaded == [1]


def test_limits_fit():
    # The library asks for these photos with an address, which must not be too long.
    assert max(photo_search.MAX_FILTERED, photo_search.MAX_RESULTS) * 45 < 7500
    assert 0 < picture_search.MIN_CLOSENESS < picture_search.MIN_ALIKE < 1


@pytest.mark.asyncio
async def test_photos_of_a_phone_can_be_left_out(client, scan, words):  # noqa: F811
    await _switch(client)
    phone = await _shown_as(scan, 1, "phone.jpg", source="phone")
    other = await _shown_as(scan, 0.9, "other.jpg")
    both = {"phone": [str(phone.id)], "not-phone": [str(other.id)]}
    for source, expected in both.items():
        answer = await _search(client, "red bicycle", source=source)
        assert answer["photos"] == expected
        # The photo itself stays, whatever it is.
        alike = await client.get(
            f"/v1/assets/{phone.id}/alike", params={"source": source}
        )
        others = [id_ for id_ in expected if id_ != str(phone.id)]
        assert alike.json()["photos"] == [str(phone.id), *others]
