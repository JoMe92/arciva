"""Galleries on the gallery host: published, managed and answered from Arciva."""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError
from sqlalchemy import delete, select

from backend.app import models
from backend.app.security import require_owner
from backend.app.services import fly_setup, galleries, gallery_host
from backend.app.version import VERSION
from backend.share.app import create_app
from backend.tests.test_galleries import _account, _share, stranger  # noqa: F401
from backend.tests.test_image_pipeline import _jpeg, add_photo  # noqa: F401

KEY = "k" * 43
ADDRESS = "https://gallery.example"


@pytest.fixture
def host(app, tmp_path, monkeypatch):
    """The real gallery host, without a network between."""
    # See `test_only_the_owner_connects`.
    monkeypatch.setitem(app.dependency_overrides, require_owner, lambda: None)
    pages = tmp_path / "pages"
    (pages / "assets").mkdir(parents=True)
    (pages / "gallery.html").write_text("page")
    key = hashlib.sha256(KEY.encode()).hexdigest()
    server = create_app(tmp_path / "host", pages, key)
    monkeypatch.setattr(gallery_host, "transport", ASGITransport(app=server))
    monkeypatch.setattr(gallery_host, "state", gallery_host._State())
    return server


@pytest_asyncio.fixture(autouse=True)
async def nothing_of_other_tests(client, TestSessionLocal):
    yield
    async with TestSessionLocal() as db:
        await db.execute(delete(models.Gallery))
        await db.execute(
            delete(models.AppSetting).where(models.AppSetting.key == "gallery_host")
        )
        await db.commit()


@pytest_asyncio.fixture
async def connected(client, host, monkeypatch, TestSessionLocal):
    monkeypatch.setattr(gallery_host, "SessionLocal", TestSessionLocal)
    answer = await client.put(
        "/v1/gallery-host", json={"address": f"{ADDRESS}/", "key": KEY}
    )
    assert answer.status_code == 200, answer.text
    assert answer.json()["address"] == ADDRESS
    return host


@pytest_asyncio.fixture
async def visitor(host):
    async with AsyncClient(
        transport=ASGITransport(app=host), base_url=ADDRESS
    ) as somebody:
        yield somebody


async def _published(client, *photos, **options) -> dict:
    gallery = await _share(client, *photos, on_host=True, **options)
    await gallery_host.synchronize()
    return (await client.get(f"/v1/galleries/{gallery['id']}")).json()


def _path(gallery: dict) -> str:
    return f"/v1/shared/{gallery['link'].rsplit('/', 1)[1]}"


@pytest.mark.asyncio
async def test_publish_see_and_answer(
    client, connected, visitor, add_photo  # noqa: F811
):
    first, second = [await add_photo(_jpeg(), name) for name in ("a.jpg", "b.jpg")]
    gallery = await _published(
        client,
        first,
        second,
        selection=True,
        stars=True,
        comments_allowed=True,
        text="Please choose",
        sender="Studio",
    )
    assert gallery["published"] and gallery["link"].startswith(f"{ADDRESS}/g/")
    assert [photo["asset_id"] for photo in gallery["photos"]] == [
        str(first.id),
        str(second.id),
    ]

    path = _path(gallery)
    seen = (await visitor.get(path)).json()
    assert (seen["title"], seen["sender"], seen["text"]) == (
        "Norway",
        "Studio",
        "Please choose",
    )
    assert str(first.id) not in json.dumps(seen)
    photo = await visitor.get(f"{path}/photos/2/preview")
    assert photo.headers["content-type"] == "image/jpeg"
    # Its address at home shows nothing.
    assert (await client.get(path)).status_code == 404

    assert (await visitor.put(f"{path}/me", json={"name": "Jana"})).is_success
    mark = {"chosen": True, "stars": 4}
    assert (await visitor.put(f"{path}/marks/2", json=mark)).is_success
    said = {
        "number": 2,
        "text": "Lighter, please",
        "shape": {"kind": "point", "points": [[0.5, 0.25]]},
    }
    assert (await visitor.post(f"{path}/comments", json=said)).is_success
    assert (await visitor.post(f"{path}/send", json={"message": "Done"})).is_success
    await gallery_host.synchronize(fetch=True)

    url = f"/v1/galleries/{gallery['id']}"
    detail = (await client.get(url)).json()
    assert detail["selection_new"] and detail["chosen"] == 1
    assert detail["open_comments"] == 1 and detail["views"] == 1
    listed = (await client.get("/v1/galleries")).json()[0]
    assert listed["selection_sent_at"] == detail["visitors"][0]["sent_at"] is not None
    assert listed["still_choosing"] == 0
    assert detail["photos"][1]["chosen_by"] == ["Jana"]
    assert detail["photos"][1]["stars"] == [["Jana", 4]]
    assert detail["visitors"][0]["message"] == "Done"
    comment = detail["comments"][0]
    assert (comment["name"], comment["shape"]) == ("Jana", said["shape"])
    assert comment["frame"] == {"turn": 0}
    grid = await client.get(f"/v1/galleries/project/{add_photo.project_id}")
    assert grid.json() == [
        {
            "asset_id": str(second.id),
            "chosen": True,
            "open_comments": 1,
            "galleries": [gallery["id"]],
        }
    ]
    assert (await client.post(f"{url}/seen")).is_success

    answer = {"number": 2, "text": "Will do"}
    assert (await client.post(f"{url}/comments", json=answer)).is_success
    change = f"{url}/comments/{comment['id']}"
    assert (await client.put(change, json={"done": True})).is_success
    person = detail["visitors"][0]["id"]
    assert (await client.post(f"{url}/visitors/{person}/reopen")).is_success
    detail = (await client.get(url)).json()
    # What the owner did is no news for the owner.
    assert not detail["selection_new"] and detail["open_comments"] == 0
    assert (detail["selection_sent_at"], detail["still_choosing"]) == (None, 1)
    seen = (await visitor.get(path)).json()
    assert [(c["text"], c["by_owner"], c["done"]) for c in seen["comments"]] == [
        ("Lighter, please", False, True),
        ("Will do", True, False),
    ]
    assert seen["me"] == {"name": "Jana", "sent": False, "sent_at": None}


@pytest.mark.asyncio
async def test_change_what_is_shared(
    client, connected, visitor, add_photo  # noqa: F811
):
    names = ("a.jpg", "b.jpg", "c.jpg")
    first, second, third = [await add_photo(_jpeg(), name) for name in names]
    gallery = await _published(client, first, second)
    path, url = _path(gallery), f"/v1/galleries/{gallery['id']}"

    assert (await client.delete(f"{url}/photos/1")).status_code == 204
    # One is there already and does not come twice.
    more = {"photo_ids": [str(second.id), str(third.id)]}
    assert (await client.post(f"{url}/photos", json=more)).status_code == 204
    await gallery_host.synchronize()
    detail = (await client.get(url)).json()
    assert [(p["number"], p["asset_id"]) for p in detail["photos"]] == [
        (2, str(second.id)),
        (3, str(third.id)),
    ]
    assert (detail["total"], detail["finished"]) == (2, 2)
    assert [photo["number"] for photo in detail["first_photos"]] == [2, 3]
    assert (await visitor.get(f"{path}/photos/1/preview")).status_code == 404
    assert (await visitor.get(f"{path}/photos/3/preview")).status_code == 200
    folder = connected.state.store.folder_of(gallery["id"].replace("-", ""))
    assert not list(folder.glob("1-*"))

    # Full size is made when it is asked for.
    options = {"title": "New", "downloads": True, "full_size": True}
    assert (await client.put(url, json=options)).is_success
    await gallery_host.synchronize()
    seen = (await visitor.get(path)).json()
    assert (seen["title"], seen["downloads"]) == ("New", "full")
    assert [photo["version"] for photo in seen["photos"]] == [2, 2]
    assert (await visitor.get(f"{path}/photos/2/download")).status_code == 200


@pytest.mark.asyncio
async def test_photo_in_the_trash_leaves_the_host(
    client, connected, visitor, add_photo, TestSessionLocal  # noqa: F811
):
    first, second = [await add_photo(_jpeg(), name) for name in ("a.jpg", "b.jpg")]
    gallery = await _published(client, first, second)
    async with TestSessionLocal() as db:
        (await db.get(models.Asset, first.id)).trashed_at = datetime.now(timezone.utc)
        await db.commit()
    await gallery_host.synchronize()
    seen = (await visitor.get(_path(gallery))).json()
    assert [photo["number"] for photo in seen["photos"]] == [2]


@pytest.mark.asyncio
@pytest.mark.parametrize("why", ["deleted", "ended", "locked"])
async def test_gallery_goes_offline(
    client, connected, visitor, add_photo, TestSessionLocal, why  # noqa: F811
):
    gallery = await _published(client, await add_photo(_jpeg(), "a.jpg"))
    assert (await visitor.get(_path(gallery))).status_code == 200
    async with TestSessionLocal() as db:
        row = await db.get(models.Gallery, uuid.UUID(gallery["id"]))
        if why == "ended":
            row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        elif why == "locked":
            user = await db.get(models.User, row.user_id)
            user.locked_at = datetime.now(timezone.utc)
        else:
            await db.delete(row)
        await db.commit()
    await gallery_host.synchronize(fetch=True)
    assert (await visitor.get(_path(gallery))).status_code == 404
    assert not list((connected.state.store.folder / "files").rglob("*.jpg"))
    if why == "locked":  # The other tests use the same account.
        async with TestSessionLocal() as db:
            (await db.get(models.User, row.user_id)).locked_at = None
            await db.commit()


@pytest.mark.asyncio
async def test_interrupted_and_tried_again(
    client, connected, visitor, add_photo, monkeypatch  # noqa: F811
):
    gallery = await _share(client, await add_photo(_jpeg(), "a.jpg"), on_host=True)
    working = gallery_host.transport

    def refuse(request):
        raise httpx.ConnectError("offline")

    monkeypatch.setattr(gallery_host, "transport", httpx.MockTransport(refuse))
    with pytest.raises(gallery_host.HostProblem):
        await gallery_host.synchronize()
    url = f"/v1/galleries/{gallery['id']}"
    assert not (await client.get(url)).json()["published"]
    monkeypatch.setattr(gallery_host, "transport", working)
    await gallery_host.synchronize()
    assert (await client.get(url)).json()["published"]


@pytest.mark.asyncio
async def test_second_account(client, connected, add_photo, stranger):  # noqa: F811
    mine = await add_photo(_jpeg(), "a.jpg")
    url = f"/v1/galleries/{(await _published(client, mine))['id']}"
    with stranger:
        for method, path, body in (
            ("GET", "", None),
            ("GET", "/photos/1/thumb", None),
            ("POST", "/seen", None),
            ("POST", "/refresh", None),
            ("POST", "/photos", {"photo_ids": [str(mine.id)]}),
            ("DELETE", "/photos/1", None),
            ("POST", "/comments", {"text": "x"}),
            ("PUT", "/comments/1", {"done": True}),
            ("DELETE", "/comments/1", None),
            ("POST", "/visitors/1/reopen", None),
        ):
            answer = await client.request(method, url + path, json=body)
            assert answer.status_code == 404, (method, path)


@pytest.mark.asyncio
async def test_wrong_key_and_other_homes(client, host, visitor):
    answer = await client.put(
        "/v1/gallery-host", json={"address": ADDRESS, "key": "x" * 43}
    )
    assert answer.status_code == 422
    assert not (await client.get("/v1/gallery-host")).json()["connected"]
    for address in ("http://gallery.example", "https://a:b@c.example", "ftp://x", ""):
        with pytest.raises(gallery_host.HostProblem):
            gallery_host.checked_address(address)

    def home(letter: str) -> dict:
        return {"Authorization": f"Bearer {KEY}", "Arciva-Home": letter * 32}

    body = {"token": "0" * 64, "page": {"title": "x"}, "photos": []}
    url = f"/v1/host/galleries/{'1' * 32}"
    assert (await visitor.put(url, json=body)).status_code == 401
    assert (await visitor.put(url, json=body, headers=home("a"))).is_success
    for method in ("PUT", "DELETE"):
        other = await visitor.request(method, url, json=body, headers=home("b"))
        assert other.status_code == 404
    listed = await visitor.get("/v1/host/galleries", headers=home("b"))
    assert listed.json() == []


@pytest.mark.asyncio
async def test_files_are_compared(visitor):
    headers = {
        "Authorization": f"Bearer {KEY}",
        "Arciva-Home": "a" * 32,
        "Content-Sha256": "0" * 64,
    }
    url = f"/v1/host/galleries/{'1' * 32}/files/1/1/preview"
    answer = await visitor.put(url, content=b"other", headers=headers)
    assert answer.status_code == 400
    wrong = f"/v1/host/galleries/..%2f..%2fetc{'1' * 20}/files/1/1/preview"
    assert not (await visitor.put(wrong, content=b"x", headers=headers)).is_success


def test_feedback_of_a_host_that_lies():
    comment = {"id": 1, "text": "x" * 5000, "created_at": "2026-01-01T00:00:00Z"}
    with pytest.raises(ValidationError):
        gallery_host.Feedback.model_validate({"feedback": 1, "comments": [comment]})
    shape = {"kind": "point", "points": [[5, 5]]}
    with pytest.raises(ValidationError):
        gallery_host.Feedback.model_validate(
            {"feedback": 1, "comments": [{**comment, "text": "x", "shape": shape}]}
        )


@pytest.mark.asyncio
async def test_disconnect_takes_everything_offline(
    client, connected, visitor, add_photo  # noqa: F811
):
    gallery = await _published(client, await add_photo(_jpeg(), "a.jpg"))
    assert (await client.delete("/v1/gallery-host")).status_code == 204
    assert (await visitor.get(_path(gallery))).status_code == 404
    assert not (await client.get("/v1/gallery-host")).json()["connected"]


@pytest.mark.asyncio
async def test_feedback_of_another_host(
    client, connected, add_photo, host, TestSessionLocal  # noqa: F811
):
    """Its count can be the same by chance."""
    gallery = await _published(client, await add_photo(_jpeg(), "a.jpg"))
    async with TestSessionLocal() as db:
        row = await db.get(models.Gallery, uuid.UUID(gallery["id"]))
        row.feedback_number = 3
        await db.commit()
    moved = {"address": "https://other.example", "key": KEY}
    assert (await client.put("/v1/gallery-host", json=moved)).is_success
    async with TestSessionLocal() as db:
        row = await db.get(models.Gallery, uuid.UUID(gallery["id"]))
        assert (row.published, row.feedback_number) == (None, 0)


@pytest.mark.asyncio
async def test_the_key_is_kept_sealed(client, connected):
    async with gallery_host.SessionLocal() as db:
        row = await db.scalar(
            select(models.AppSetting).where(models.AppSetting.key == "gallery_host")
        )
        assert KEY not in json.dumps(row.value)
    assert KEY not in (await client.get("/v1/gallery-host")).text


TOKEN = "FlyV1 secret-token-for-test"


class _Fly:
    """As much of Fly.io as the setup needs."""

    def __init__(self, public: bool = True) -> None:
        self.public = public
        self.app = False
        self.ips: list = []
        self.volumes: list = []
        self.machines: list = []
        self.restarts = 0

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.url.host == "ghcr.io":
            assert "secret" not in str(request.headers)
            if "/manifests/" in request.url.path:
                wanted = f"/v2/jome92/arciva-gallery-host/manifests/{VERSION}"
                assert request.url.path == wanted
            return httpx.Response(200 if self.public else 403, json={"token": "t"})
        assert request.headers["Authorization"] == "FlyV1 secret-token-for-test"
        path = request.url.path.removeprefix("/v1/apps")
        body = json.loads(request.content) if request.content else None
        if path == "":
            assert body == {"app_name": "my-gallery", "org_slug": "personal"}
            self.app = True
            return httpx.Response(201, json={})
        if not self.app:
            return httpx.Response(404, json={})
        kept = {
            "ip_assignments": self.ips,
            "volumes": self.volumes,
            "machines": self.machines,
        }
        parts = path.split("/")[2:]
        if not parts:
            return httpx.Response(200, json={})
        rows = kept[parts[0]]
        if request.method == "GET" and len(parts) > 1:
            return httpx.Response(200, json=rows[0])
        if parts[-1] == "extend":
            rows[0].update(body)
            return httpx.Response(200, json={"volume": rows[0], "needs_restart": True})
        if parts[-1] == "restart":
            self.restarts += 1
            return httpx.Response(200, json={"ok": True})
        if request.method == "GET":
            found = {"ips": rows} if parts[0] == "ip_assignments" else rows
            return httpx.Response(200, json=found)
        if len(parts) > 1:
            rows[0].update(body)
        else:
            rows.append({"id": f"{parts[0]}-1", "state": "created", **body})
        return httpx.Response(200, json=rows[-1])


@pytest.mark.asyncio
async def test_set_up_at_fly(client, monkeypatch, caplog):
    fly, connections = _Fly(), []

    async def connect(address, key):
        connections.append((address, key))

    monkeypatch.setattr(fly_setup, "transport", httpx.MockTransport(fly))
    monkeypatch.setattr(fly_setup, "_connect", connect)
    for _ in range(2):  # The second time goes on with what is there.
        await fly_setup.set_up("FlyV1 secret-token-for-test", "my-gallery", "personal")
    assert [ip["type"] for ip in fly.ips] == ["shared_v4", "v6"]
    assert len(fly.volumes) == len(fly.machines) == 1
    assert fly.volumes[0]["size_gb"] == 1
    config = fly.machines[0]["config"]
    address, key = connections[-1]
    assert address == "https://my-gallery.fly.dev"
    wanted = hashlib.sha256(key.encode()).hexdigest()
    assert config["env"]["GALLERY_KEY_SHA256"] == wanted
    assert key not in json.dumps(config)
    assert "secret-token" not in caplog.text

    # The limit that somebody has set there stays, and so does a version that runs when
    # there is no newer one to load.
    fly.machines[0]["config"]["env"]["GALLERY_GB_A_DAY"] = "7"
    fly.machines[0]["config"]["image"] = "ghcr.io/jome92/arciva:gallery-host-0.54.0"
    fly.public = False
    await fly_setup.set_up(TOKEN, "my-gallery", "personal", existing=True)
    config = fly.machines[0]["config"]
    assert config["env"]["GALLERY_GB_A_DAY"] == "7"
    assert config["image"].endswith("gallery-host-0.54.0")

    fly.machines[0]["config"]["env"] = {}
    with pytest.raises(gallery_host.HostProblem, match="another application"):
        await fly_setup.set_up("FlyV1 secret-token-for-test", "my-gallery", "personal")


@pytest.fixture
def at_fly(monkeypatch):
    """Answers like Fly.io, and what `change` says before."""

    def use(fly, change=lambda request: None):
        def answer(request):
            return change(request) or fly(request)

        monkeypatch.setattr(fly_setup, "transport", httpx.MockTransport(answer))
        return fly

    return use


@pytest.mark.asyncio
async def test_image_that_is_not_public(client, host, at_fly):
    async def state() -> str:
        return (await client.get("/v1/gallery-host/image")).json()["state"]

    at_fly(_Fly())
    assert await state() == "ready"
    fly = at_fly(_Fly(public=False))
    assert await state() == "missing"
    with pytest.raises(gallery_host.HostProblem, match="not published yet"):
        await fly_setup.set_up(TOKEN, "my-gallery", "personal")
    assert not fly.app

    def silent(request):
        if request.url.host == "ghcr.io":
            raise httpx.ConnectError("offline")

    fly = at_fly(_Fly(), silent)
    assert await state() == "unknown"
    with pytest.raises(gallery_host.HostProblem, match="GitHub does not answer"):
        await fly_setup.set_up(TOKEN, "my-gallery", "personal")
    assert not fly.app


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "image, asked",
    [
        ("ghcr.io/me/own", "/v2/me/own/manifests/latest"),
        ("ghcr.io/me/own:1", "/v2/me/own/manifests/1"),
        ("ghcr.io/me/own:1@sha256:ab", "/v2/me/own/manifests/sha256:ab"),
        ("registry.fly.io/own:1", None),
    ],
)
async def test_own_image(monkeypatch, image, asked):
    paths = []

    def answer(request):
        paths.append(request.url.path)
        return httpx.Response(200, json={"token": "t"})

    monkeypatch.setattr(fly_setup.get_settings(), "gallery_host_image", image)
    monkeypatch.setattr(fly_setup, "transport", httpx.MockTransport(answer))
    assert fly_setup.image_name() == image
    assert await fly_setup.image_state() == "ready"
    assert paths[1:] == ([asked] if asked else [])


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "app, listed, existing, message",
    [
        (403, 401, False, "“FlyV1” at the beginning"),
        (401, 401, False, "“FlyV1” at the beginning"),
        (403, 200, False, "name is taken"),
        (403, 404, False, "Create one for the organisation"),
        (403, 401, True, "for this name"),
        (403, 200, True, "Check the name"),
        (404, 200, True, "no gallery host with this name"),
    ],
)
async def test_what_is_wrong_with_a_token(at_fly, app, listed, existing, message):
    def refuse(request):
        if request.url.host != "api.machines.dev":
            return None
        assert request.method == "GET"
        if request.url.path == "/v1/apps":
            assert request.url.params["org_slug"] == "personal"
            return httpx.Response(listed, json={"apps": []})
        return httpx.Response(app, json={"error": "unauthorized"})

    at_fly(_Fly(), refuse)
    with pytest.raises(gallery_host.HostProblem, match=message):
        await fly_setup.set_up(TOKEN, "my-gallery", "personal", existing)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "status, error, message",
    [
        (403, "unauthorized", "Create one for the organisation"),
        (422, "Name has already been taken", "name is taken"),
    ],
)
async def test_application_cannot_be_created(at_fly, status, error, message):
    def refuse(request):
        if request.method == "POST" and request.url.path == "/v1/apps":
            return httpx.Response(status, json={"error": error})

    at_fly(_Fly(), refuse)
    with pytest.raises(gallery_host.HostProblem, match=message):
        await fly_setup.set_up(TOKEN, "my-gallery", "personal")


@pytest.mark.asyncio
async def test_the_first_word_of_a_token_was_not_copied(monkeypatch):
    for given, sent in (
        ("fm2_abc", "FlyV1 fm2_abc"),
        ("FlyV1 fm2_abc", "FlyV1 fm2_abc"),
        ("personal", "Bearer personal"),
    ):
        async with fly_setup._client(given) as client:
            assert client.headers["Authorization"] == sent


@pytest.mark.asyncio
async def test_enlarge_the_storage(client, host, at_fly, monkeypatch, caplog):
    fly = at_fly(_Fly())
    url = "/v1/gallery-host/fly/storage"
    body = {"token": TOKEN, "size_gb": 10, "price_accepted": True}
    assert (await client.post(url, json=body)).status_code == 409  # Not at Fly.io

    async def address(db):
        return "https://my-gallery.fly.dev"

    async def connect(address, key):
        pass

    monkeypatch.setattr(gallery_host, "address", address)
    monkeypatch.setattr(fly_setup, "_connect", connect)
    assert (await client.post(url, json=body)).status_code == 422  # Nothing there
    await fly_setup.set_up(TOKEN, "my-gallery", "personal")
    fly.volumes.append({"id": "volumes-2", "state": "created", "size_gb": 1})

    # Only with a yes to the price.
    for wrong in ({"price_accepted": False}, {"size_gb": 1}, {"size_gb": 1000}):
        assert (await client.post(url, json={**body, **wrong})).status_code == 422
    without = {name: body[name] for name in ("token", "size_gb")}
    assert (await client.post(url, json=without)).status_code == 422
    assert fly.volumes[0]["size_gb"] == 1

    fly.machines[0]["state"] = "started"
    answer = await client.post(url, json=body)
    assert answer.status_code == 204, answer.text
    assert [volume["size_gb"] for volume in fly.volumes] == [10, 1]
    assert fly.restarts == 1
    again = await client.post(url, json=body)
    assert again.status_code == 422 and "10 GB already" in again.text
    assert "secret-token" not in caplog.text


@pytest.mark.asyncio
async def test_space_and_limit_of_a_day(client, connected, visitor):
    connected.state.store.set_bytes_a_day(2 * 1000**3)
    space = (await client.get("/v1/gallery-host/space")).json()
    assert 0 < space["free_bytes"] < space["total_bytes"]
    url = "/v1/gallery-host/limit"
    assert (await client.put(url, json={"gb_a_day": 5})).status_code == 204
    assert connected.state.store.bytes_a_day == 5 * 1000**3
    for wrong in (0, 1001, "x"):
        assert (await client.put(url, json={"gb_a_day": wrong})).status_code == 422
    # Nobody else may ask or change it.
    assert (await visitor.get("/v1/host/space")).status_code == 401
    limit = {"gb_a_day": 1000}
    assert (await visitor.put("/v1/host/limit", json=limit)).status_code == 401


@pytest.mark.asyncio
async def test_gallery_host_of_an_older_version(client, connected, monkeypatch):
    def old(request):
        return httpx.Response(404, json={"detail": "Not Found"})

    monkeypatch.setattr(gallery_host, "transport", httpx.MockTransport(old))
    space = await client.get("/v1/gallery-host/space")
    assert space.status_code == 200 and set(space.json().values()) == {None}
    answer = await client.put("/v1/gallery-host/limit", json={"gb_a_day": 5})
    assert answer.status_code == 502 and "Update it first" in answer.text


@pytest.mark.asyncio
async def test_what_a_gallery_needs(client, add_photo, stranger):  # noqa: F811
    photo = await add_photo(_jpeg(), "a.jpg")
    body = {"photo_ids": [str(photo.id)], "full_size": True}
    url = "/v1/gallery-host/need"
    full = (await client.post(url, json=body)).json()
    web = (await client.post(url, json={**body, "full_size": False})).json()
    assert full["stored_bytes"] > web["stored_bytes"] > web["download_bytes"] > 0
    with stranger:
        nothing = (await client.post(url, json=body)).json()
    assert nothing == {"stored_bytes": 0, "download_bytes": 0}


def test_estimate_of_full_size():
    stored, downloads = galleries.estimate([(6000, 4000)] * 60, True)
    assert 0.9e9 < stored < 1.1e9
    assert downloads < stored
    # A small photo is not made larger, and an unknown size counts as usual.
    assert galleries.estimate([(100, 100)], False)[0] < 10_000
    assert galleries.estimate([(None, None)], True)[0] == round(stored / 60)


@pytest.mark.asyncio
async def test_only_the_owner_connects(client):
    for method, path in (
        ("PUT", ""),
        ("POST", "/fly"),
        ("DELETE", ""),
        ("GET", "/image"),
        ("PUT", "/limit"),
        ("POST", "/fly/storage"),
    ):
        body = {"address": ADDRESS, "key": KEY, "token": KEY, "name": "my-gallery"}
        answer = await client.request(method, f"/v1/gallery-host{path}", json=body)
        assert answer.status_code in (401, 403), path


@pytest.mark.asyncio
async def test_fly_needs_a_way_to_pay(monkeypatch):
    fly = _Fly()

    def answer(request):
        if request.method == "POST" and request.url.path.endswith("/machines"):
            text = "We require your billing information"
            return httpx.Response(422, json={"error": text})
        return fly(request)

    monkeypatch.setattr(fly_setup, "transport", httpx.MockTransport(answer))
    with pytest.raises(gallery_host.HostProblem, match="way to pay"):
        await fly_setup.set_up("FlyV1 secret-token-for-test", "my-gallery", "personal")
