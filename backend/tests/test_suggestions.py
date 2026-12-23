import uuid
from io import BytesIO

import pytest
from PIL import Image

from backend.app.storage import PosixStorage

from test_image_pipeline import add_photo  # noqa: F401


def _photo(low: int, high: int) -> bytes:
    ramp = Image.linear_gradient("L").resize((600, 400))
    image = ramp.point(lambda level: low + level * (high - low) // 255).convert("RGB")
    with BytesIO() as buffer:
        image.save(buffer, format="JPEG", quality=95)
        return buffer.getvalue()


@pytest.mark.asyncio
async def test_suggestions_depend_on_the_photo(client, add_photo):  # noqa: F811
    storage = PosixStorage.from_env()
    photos = {}
    for name, high in (("dark", 90), ("good", 250), ("waiting", 200)):
        data = _photo(2, high)
        photos[name] = asset = await add_photo(data)
        if name != "waiting":
            storage.derivative_path(asset.sha256, "thumb_1024", "jpg").write_bytes(data)
    ids = {name: str(asset.id) for name, asset in photos.items()}
    project = f"/v1/projects/{add_photo.project_id}"

    response = await client.post(
        f"{project}/assets/suggested-adjustments",
        json={"asset_ids": [*ids.values(), str(uuid.uuid4())]},
    )
    assert response.status_code == 200
    found = response.json()
    # Without a preview there is nothing to look at.
    assert set(found) == {ids["dark"], ids["good"]}
    assert found[ids["dark"]]["exposure"]["exposure"] > 0.4
    assert found[ids["good"]]["exposure"]["exposure"] == 0
    assert found[ids["dark"]]["color"] == {"temperature": 0, "tint": 0}
    assert "crop" not in found[ids["dark"]]

    # Nothing is saved.
    detail = await client.get(
        f"/v1/assets/{ids['dark']}", params={"project_id": str(add_photo.project_id)}
    )
    state = detail.json()["metadata_state"] or {}
    assert "quick_fix" not in (state.get("edits") or {})


@pytest.mark.asyncio
async def test_suggestions_need_a_project_of_ones_own(client):
    url = f"/v1/projects/{uuid.uuid4()}/assets/suggested-adjustments"
    response = await client.post(url, json={"asset_ids": [str(uuid.uuid4())]})
    assert response.status_code == 404
