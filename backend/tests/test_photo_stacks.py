"""Photos of a project that lie on each other."""

import uuid

import pytest

from backend.app import models

from test_image_pipeline import _jpeg, add_photo  # noqa: F401


async def _photos(add_photo, *names):  # noqa: F811
    return [str((await add_photo(_jpeg(), name)).id) for name in names]


def _url(add_photo):  # noqa: F811
    return f"/v1/projects/{add_photo.project_id}/stacks"


async def _stack(client, url, *asset_ids, cover=None):
    body = {"cover_id": cover or asset_ids[0], "asset_ids": asset_ids}
    response = await client.put(url, json=body)
    assert response.status_code == 200, response.text
    return _sets(response.json())


def _sets(stacks):
    return {stack["cover_id"]: set(stack["asset_ids"]) for stack in stacks}


@pytest.mark.asyncio
async def test_make_change_and_dissolve(client, add_photo):  # noqa: F811
    url = _url(add_photo)
    a, b, c, d, e = await _photos(add_photo, *(f"{name}.jpg" for name in "abcde"))
    assert (await client.get(url)).json() == []
    assert await _stack(client, url, a, b, c) == {a: {a, b, c}}
    # Another photo on top.
    assert await _stack(client, url, a, b, c, cover=c) == {c: {a, b, c}}
    assert await _stack(client, url, d, e) == {c: {a, b, c}, d: {d, e}}

    # One photo of the stack dissolves it, and only it.
    left = await client.post(f"{url}:dissolve", json={"asset_ids": [a]})
    assert _sets(left.json()) == {d: {d, e}}
    assert _sets((await client.get(url)).json()) == {d: {d, e}}


@pytest.mark.asyncio
async def test_photos_leave_their_old_stack(client, add_photo):  # noqa: F811
    url = _url(add_photo)
    a, b, c, d = await _photos(add_photo, *(f"{name}.jpg" for name in "abcd"))
    await _stack(client, url, a, b, c)
    # The photo on top of the old stack is on top of the new one.
    stacks = await _stack(client, url, a, d)
    assert stacks.pop(a) == {a, d}
    assert list(stacks.values()) == [{b, c}] and set(stacks) <= {b, c}
    # Nothing lies on a single photo.
    assert await _stack(client, url, d, b) == {d: {d, b}}


@pytest.mark.asyncio
async def test_removed_photos(client, add_photo):  # noqa: F811
    url = _url(add_photo)
    a, b, c = await _photos(add_photo, *(f"{name}.jpg" for name in "abc"))
    await _stack(client, url, a, b, c)
    remove = f"/v1/projects/{add_photo.project_id}/assets:remove"
    assert (await client.post(remove, json={"asset_ids": [a]})).is_success
    assert _sets((await client.get(url)).json()) == {b: {b, c}}
    assert (await client.post(remove, json={"asset_ids": [b]})).is_success
    assert (await client.get(url)).json() == []

    link = f"/v1/projects/{add_photo.project_id}/assets:link"
    assert (await client.post(link, json={"asset_ids": [a, b]})).is_success
    assert _sets((await client.get(url)).json()) == {a: {a, b, c}}


@pytest.mark.asyncio
async def test_both_files_of_a_shot(client, add_photo):  # noqa: F811
    url = _url(add_photo)
    raw, jpeg, other = await _photos(add_photo, "x.RAF", "x.JPG", "y.jpg")
    # The list of the photos finds the pairs.
    listed = await client.get(f"/v1/projects/{add_photo.project_id}/assets")
    assert listed.is_success
    assert await _stack(client, url, raw, other) == {raw: {raw, jpeg, other}}


@pytest.mark.asyncio
async def test_refused_stacks(client, add_photo, TestSessionLocal):  # noqa: F811
    url = _url(add_photo)
    a, b = await _photos(add_photo, "a.jpg", "b.jpg")
    unknown = str(uuid.uuid4())
    for cover, asset_ids, status in (
        (a, [a], 422),
        (a, [a, a], 422),
        (unknown, [a, b], 422),
        (a, [a, unknown], 404),
    ):
        body = {"cover_id": cover, "asset_ids": asset_ids}
        assert (await client.put(url, json=body)).status_code == status
    assert (
        await client.post(f"{url}:dissolve", json={"asset_ids": [unknown]})
    ).status_code == 404

    # A project of another user.
    await _stack(client, url, a, b)
    async with TestSessionLocal() as db:
        other = models.User(id=uuid.uuid4(), email="s@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get(models.Project, add_photo.project_id)).user_id = other.id
        await db.commit()
    assert (await client.get(url)).status_code == 404
    body = {"cover_id": b, "asset_ids": [a, b]}
    assert (await client.put(url, json=body)).status_code == 404
    assert (
        await client.post(f"{url}:dissolve", json={"asset_ids": [a]})
    ).status_code == 404
