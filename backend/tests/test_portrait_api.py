"""Masks in a portrait are suggestions until the photographer chooses them."""

import base64
import uuid
from collections.abc import Awaitable, Callable
from unittest.mock import AsyncMock

import pytest
import pytest_asyncio
from httpx import AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app import models
from backend.app.services import derivatives, edit_models, portrait_masks
from backend.app.storage import PosixStorage

from test_image_pipeline import add_photo  # noqa: F401
from test_object_tools import _png, _with_preview


@pytest_asyncio.fixture
async def portrait(
    add_photo: Callable[..., Awaitable[models.Asset]],  # noqa: F811
) -> models.Asset:
    return await _with_preview(add_photo)


@pytest.fixture
def find(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    model = AsyncMock(return_value=[])
    monkeypatch.setattr(portrait_masks, "find", model)
    return model


@pytest.mark.asyncio
async def test_portrait_choices(
    client: AsyncClient, portrait: models.Asset, find: AsyncMock
) -> None:
    masks = [_png(Image.new("L", (60, 40), value)) for value in (30, 70, 120)]
    find.return_value = [
        portrait_masks.Portrait(
            (0.2, 0.1, 0.2, 0.3), {"face": masks[0], "eyes": masks[1]}
        ),
        portrait_masks.Portrait((0.6, 0.1, 0.2, 0.3), {"face": masks[2]}),
    ]
    url = f"/v1/assets/{portrait.id}"
    response = await client.post(f"{url}/portrait-masks")
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    storage = PosixStorage.from_env()
    _, preview = derivatives.find_preview(portrait, storage)
    find.assert_awaited_once_with(preview)
    first, second = response.json()["people"]
    assert first["box"] == [0.2, 0.1, 0.2, 0.3]
    assert [part["kind"] for part in first["parts"]] == ["face", "eyes"]
    assert [part["kind"] for part in second["parts"]] == ["face"]
    parts = first["parts"] + second["parts"]
    assert [base64.b64decode(part["png"]) for part in parts] == masks
    folder = storage.edit_images(portrait.id)
    assert not list(folder.glob("*.png"))

    chosen = base64.b64decode(first["parts"][1]["png"])
    saved = await client.post(f"{url}/edit-images", content=chosen)
    assert saved.status_code == 201, saved.text
    assert list(folder.glob("*.png")) == [folder / f"{saved.json()['name']}.png"]


@pytest.mark.asyncio
async def test_no_portrait(
    client: AsyncClient, portrait: models.Asset, find: AsyncMock
) -> None:
    response = await client.post(f"/v1/assets/{portrait.id}/portrait-masks")
    assert response.status_code == 200
    assert response.json() == {"people": []}


@pytest.mark.asyncio
async def test_portrait_needs_a_preview(
    client: AsyncClient, portrait: models.Asset, find: AsyncMock
) -> None:
    PosixStorage.from_env().remove_derivatives(portrait.sha256)
    response = await client.post(f"/v1/assets/{portrait.id}/portrait-masks")
    assert response.status_code == 404
    find.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "error,status",
    [(edit_models.ModelUnavailable, 503), (OSError, 422), (ValueError, 422)],
)
async def test_portrait_failure(
    client: AsyncClient,
    portrait: models.Asset,
    find: AsyncMock,
    error: type[Exception],
    status: int,
) -> None:
    find.side_effect = error("private path")
    response = await client.post(f"/v1/assets/{portrait.id}/portrait-masks")
    assert response.status_code == status
    assert "private path" not in response.text


@pytest.mark.asyncio
async def test_portrait_of_another_account(
    client: AsyncClient,
    portrait: models.Asset,
    find: AsyncMock,
    db_session: AsyncSession,
) -> None:
    other = models.User(
        id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", password_hash="x"
    )
    db_session.add(other)
    await db_session.flush()
    (await db_session.get(models.Asset, portrait.id)).user_id = other.id
    await db_session.commit()
    response = await client.post(f"/v1/assets/{portrait.id}/portrait-masks")
    assert response.status_code == 404
    find.assert_not_called()
