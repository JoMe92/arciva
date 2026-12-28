"""What visitors can do on the gallery host, and what they cannot."""

from __future__ import annotations

import io
import subprocess
import sys
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.share.app import create_app
from backend.share.proxy import LOOKING_BYTES, Proxy, TrafficLimit
from backend.share.rules import passwords
from backend.share.store import Store

PAGE = {
    "title": "Coast",
    "sender": "Studio",
    "text": "",
    "cover": 1,
    "downloads": "web",
    "selection": True,
    "selection_limit": 2,
    "stars": True,
    "comments_allowed": True,
}
POINT = {"kind": "point", "points": [[0.5, 0.25]]}


@pytest.fixture
def host(tmp_path: Path):
    pages = tmp_path / "pages"
    (pages / "assets").mkdir(parents=True)
    (pages / "gallery.html").write_text("<title>Gallery</title>")
    app = create_app(tmp_path / "data", pages)
    store: Store = app.state.store

    def add(token: str, page: dict | None = None, **more) -> None:
        store.add_gallery(
            gallery_id=token,
            token=token,
            page={**PAGE, **(page or {})},
            photos=[(300, 200), (200, 300)],
            **more,
        )
        for number in (1, 2):
            for size in ("thumb", "preview"):
                path = store.file(token, number, 1, size)
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(f"{token}-{number}-{size}".encode())

    return app, add


def visitor(app, token: str, name: str = "Anna") -> TestClient:
    client = TestClient(app, base_url="https://host")
    assert client.put(f"/v1/shared/{token}/me", json={"name": name}).status_code == 204
    return client


def test_needs_nothing_of_the_application() -> None:
    code = (
        "import sys, backend.share.app\n"
        "assert not [name for name in sys.modules if name.startswith('backend.app')]"
    )
    root = Path(__file__).resolve().parents[2]
    subprocess.run([sys.executable, "-c", code], check=True, cwd=root)


def test_looking_needs_no_name(host) -> None:
    app, add = host
    add("one")
    client = TestClient(app, base_url="https://host")
    gallery = client.get("/v1/shared/one").json()
    assert gallery["title"] == "Coast" and gallery["me"] is None
    assert [photo["number"] for photo in gallery["photos"]] == [1, 2]
    photo = client.get("/v1/shared/one/photos/1/thumb")
    assert photo.content == b"one-1-thumb"
    assert (
        client.get(
            "/v1/shared/one/photos/1/thumb",
            headers={"If-None-Match": photo.headers["etag"]},
        ).status_code
        == 304
    )
    assert (
        client.put("/v1/shared/one/marks/1", json={"chosen": True}).status_code == 401
    )


def test_each_visitor_has_an_own_selection(host) -> None:
    app, add = host
    add("one")
    anna, ben = visitor(app, "one"), visitor(app, "one", "Ben")
    anna.put("/v1/shared/one/marks/1", json={"chosen": True, "stars": 4})
    ben.put("/v1/shared/one/marks/2", json={"chosen": True})

    def chosen(client: TestClient) -> list[tuple[bool, int]]:
        photos = client.get("/v1/shared/one").json()["photos"]
        return [(photo["chosen"], photo["stars"]) for photo in photos]

    assert chosen(anna) == [(True, 4), (False, 0)]
    assert chosen(ben) == [(False, 0), (True, 0)]
    assert anna.post("/v1/shared/one/send", json={"message": "Done"}).status_code == 204
    assert anna.put("/v1/shared/one/marks/2", json={"chosen": True}).status_code == 409
    assert ben.put("/v1/shared/one/marks/1", json={"chosen": True}).status_code == 204


def test_many_photos_at_once(host) -> None:
    app, add = host
    add("one")
    anna, url = visitor(app, "one"), "/v1/shared/one"

    def choose(numbers: list[int], chosen: bool = True) -> int:
        body = {"numbers": numbers, "chosen": chosen}
        return anna.put(f"{url}/marks", json=body).status_code

    def marks() -> list[tuple[bool, int]]:
        photos = anna.get(url).json()["photos"]
        return [(photo["chosen"], photo["stars"]) for photo in photos]

    anna.put(f"{url}/marks/2", json={"chosen": False, "stars": 3})
    assert choose([1, 2, 2]) == 204
    assert marks() == [(True, 0), (True, 3)]
    # One photo that is not there, and nothing changes.
    assert choose([1, 99], False) == 404
    assert choose([]) == choose([1] * 2001) == 422
    assert marks() == [(True, 0), (True, 3)]
    assert choose([1, 2], False) == 204
    assert marks() == [(False, 0), (False, 3)]
    anna.post(f"{url}/send", json={})
    assert choose([1]) == 409
    looking = TestClient(app)
    body = {"numbers": [1], "chosen": True}
    assert looking.put(f"{url}/marks", json=body).status_code == 401


def test_comments_with_a_place(host) -> None:
    app, add = host
    add("one")
    anna, ben = visitor(app, "one"), visitor(app, "one", "Ben")
    made = anna.post(
        "/v1/shared/one/comments",
        json={"number": 1, "text": "<b>Here</b>", "shape": POINT},
    ).json()
    (seen,) = ben.get("/v1/shared/one").json()["comments"]
    assert (seen["text"], seen["name"], seen["mine"]) == ("<b>Here</b>", "Anna", False)
    assert seen["shape"] == POINT
    assert ben.delete(f"/v1/shared/one/comments/{made['id']}").status_code == 404
    assert anna.delete(f"/v1/shared/one/comments/{made['id']}").status_code == 204


@pytest.mark.parametrize(
    "body",
    [
        {"number": 1, "text": " "},
        {"number": 1, "text": "x" * 2001},
        {"text": "x", "shape": POINT},
        {"number": 1, "text": "x", "shape": {"kind": "point", "points": [[2, 0]]}},
        {"number": 1, "text": "x", "shape": {"kind": "area", "points": [[0, 0]]}},
        {"number": 1, "text": "x", "shape": {"kind": "line", "points": [[0, 0]] * 201}},
        {"number": 1, "text": "x", "shape": {"kind": "script", "points": [[0, 0]]}},
    ],
)
def test_wrong_comments(host, body) -> None:
    app, add = host
    add("one")
    anna = visitor(app, "one")
    assert anna.post("/v1/shared/one/comments", json=body).status_code == 422
    assert anna.get("/v1/shared/one").json()["comments"] == []


def test_visitors_stay_in_their_gallery(host) -> None:
    app, add = host
    add("one")
    add("two")
    anna = visitor(app, "one")
    made = anna.post("/v1/shared/one/comments", json={"text": "Hello"}).json()
    secret = anna.cookies["visitor_one"]
    other = TestClient(app, base_url="https://host", cookies={"visitor_two": secret})
    assert other.get("/v1/shared/two").json()["me"] is None
    known = visitor(app, "two")
    assert known.delete(f"/v1/shared/two/comments/{made['id']}").status_code == 404


def test_password(host) -> None:
    app, add = host
    add("one", password_hash=passwords.hash("right password"))
    client = TestClient(app, base_url="https://host")
    for path in ("", "/photos/1/thumb", "/download"):
        answer = client.get(f"/v1/shared/one{path}")
        assert answer.status_code == 403 and "Coast" not in answer.text
    assert client.put("/v1/shared/one/me", json={"name": "A"}).status_code == 403
    wrong = client.post("/v1/shared/one/visit", json={"password": "wrong"})
    assert wrong.status_code == 400
    right = client.post("/v1/shared/one/visit", json={"password": "right password"})
    cookie = right.headers["set-cookie"]
    assert "HttpOnly" in cookie and "Secure" in cookie
    assert client.get("/v1/shared/one").status_code == 200
    with app.state.store.open() as db:
        db.execute("UPDATE galleries SET password_hash = 'another'")
    assert client.get("/v1/shared/one").status_code == 403


def test_guessing_ends(host) -> None:
    app, add = host
    add("one", password_hash=passwords.hash("right password"))
    client = TestClient(app, base_url="https://host")
    answers = [
        client.post("/v1/shared/one/visit", json={"password": "wrong"}).status_code
        for _ in range(11)
    ]
    assert answers == [400] * 10 + [429]


def test_ended_is_like_unknown(host) -> None:
    app, add = host
    add("one", ends_at=datetime.now(timezone.utc) - timedelta(seconds=1))
    client = TestClient(app, base_url="https://host")
    ended, unknown = client.get("/v1/shared/one"), client.get("/v1/shared/none")
    assert ended.status_code == unknown.status_code == 404
    assert ended.content == unknown.content
    assert client.get("/v1/shared/one/photos/1/thumb").status_code == 404
    assert client.get("/g/one").content == client.get("/g/none").content
    assert client.head("/g/one").status_code == client.head("/g/none").status_code
    assert client.head("/g/one").status_code == 200


def test_downloads(host) -> None:
    app, add = host
    add("one")
    add("none", {"downloads": None})
    client = TestClient(app, base_url="https://host")
    with zipfile.ZipFile(
        io.BytesIO(client.get("/v1/shared/one/download").content)
    ) as archive:
        assert archive.testzip() is None
        assert archive.namelist() == ["Coast-001.jpg", "Coast-002.jpg"]
        assert archive.read("Coast-002.jpg") == b"one-2-preview"
    assert client.get("/v1/shared/none/download").status_code == 403
    assert client.get("/v1/shared/none/photos/1/download").status_code == 403
    assert client.get("/v1/shared/one/photos/1/full").status_code == 404


def test_downloads_of_some_photos(host) -> None:
    app, add = host
    add("one")
    add("off", {"downloads": None})
    client, url = TestClient(app), "/v1/shared/one"
    photos = client.get(url).json()["photos"]
    for photo in photos:
        single = client.get(f"{url}/photos/{photo['number']}/download")
        assert photo["bytes"] == len(single.content)

    def names(numbers: str) -> list[str]:
        answer = client.get(f"{url}/download", params={"numbers": numbers})
        assert answer.status_code == 200
        return zipfile.ZipFile(io.BytesIO(answer.content)).namelist()

    assert [name[-7:] for name in names("2")] == ["002.jpg"]
    assert len(names("1,2,99")) == 2
    for numbers, status in (("99", 404), ("", 422), ("1;2", 422), ("../1", 422)):
        answer = client.get(f"{url}/download", params={"numbers": numbers})
        assert answer.status_code == status, numbers
    assert "bytes" not in client.get("/v1/shared/off").json()["photos"][0]
    assert client.get("/v1/shared/off/download?numbers=1").status_code == 403


def test_options_that_are_off(host) -> None:
    app, add = host
    add("one", {"selection": False, "stars": False, "comments_allowed": False})
    anna = visitor(app, "one")
    for body in ({"chosen": True}, {"stars": 3}):
        assert anna.put("/v1/shared/one/marks/1", json=body).status_code == 403
    assert anna.post("/v1/shared/one/comments", json={"text": "x"}).status_code == 403
    assert anna.post("/v1/shared/one/send", json={}).status_code == 403


def test_other_websites_and_large_bodies(host) -> None:
    app, add = host
    add("one")
    client = TestClient(app, base_url="https://host")
    for headers in ({"Sec-Fetch-Site": "cross-site"}, {"Origin": "https://evil"}):
        answer = client.put("/v1/shared/one/me", json={"name": "A"}, headers=headers)
        assert answer.status_code == 403
    large = client.put("/v1/shared/one/me", json={"name": "A" * 40_000})
    assert large.status_code == 413
    headers = client.get("/g/one").headers
    assert "frame-ancestors 'none'" in headers["content-security-policy"]
    assert headers["referrer-policy"] == "no-referrer"
    assert "noindex" in headers["x-robots-tag"]


def test_the_link_is_not_kept(host, tmp_path: Path) -> None:
    app, add = host
    app.state.store.add_gallery(
        gallery_id="id", token="secret-of-the-link", page=PAGE, photos=[]
    )
    for path in (tmp_path / "data").glob("galleries.sqlite3*"):
        assert b"secret-of-the-link" not in path.read_bytes()


def test_traffic_ends_for_the_day_and_survives_a_restart(host) -> None:
    app, add = host
    add("one")
    store = app.state.store
    day = datetime.now(timezone.utc).date().isoformat()
    store.add_traffic(day, 900)

    def client() -> TestClient:
        return TestClient(TrafficLimit(app, store, 1000), base_url="https://host")

    downloads = ("/v1/shared/one/download", "/v1/shared/one/photos/1/download")
    first = client()
    assert first.get("/v1/shared/one").json()["downloads_paused"] is False
    # Only the downloads pause.
    assert first.get("/v1/shared/one").json()["downloads_paused"] is True
    assert [first.get(path).status_code for path in downloads] == [503, 503]
    assert first.get("/v1/shared/one/photos/1/preview").status_code == 200
    assert first.get("/health").status_code == 200
    store.add_traffic(day, 100)
    assert store.traffic(day) == 1000
    assert client().get(downloads[0]).status_code == 503

    # A higher limit counts at once, and after a restart.
    store.set_bytes_a_day(10_000_000)
    assert first.get(downloads[1]).status_code == 200
    assert Store(store.folder).bytes_a_day == 10_000_000

    # Looking has an end as well, but Arciva still gets through.
    store.add_traffic(day, 10_000_000 + LOOKING_BYTES)
    assert client().get("/v1/shared/one").status_code == 503
    assert client().get("/v1/host/galleries").status_code == 401
    store.add_traffic("2000-01-01", 5)
    store.add_traffic(day, 1)
    assert store.traffic("2000-01-01") == 0


@pytest.mark.parametrize(
    "headers, expected",
    [
        ([("Fly-Client-IP", "203.0.113.7")], "203.0.113.7"),
        ([("Fly-Client-IP", "203.0.113.7"), ("X-Forwarded-For", "1.2.3.4")], None),
        ([("Fly-Client-IP", "1.2.3.4"), ("Fly-Client-IP", "203.0.113.7")], ""),
        ([("Fly-Client-IP", "somebody")], ""),
        ([], ""),
    ],
)
def test_only_the_header_of_the_proxy_names_the_visitor(headers, expected) -> None:
    seen = {}

    async def inner(scope, receive, send) -> None:
        seen.update(client=scope["client"], scheme=scope["scheme"])
        await send({"type": "http.response.start", "status": 204, "headers": []})
        await send({"type": "http.response.body"})

    client = TestClient(Proxy(inner, "Fly-Client-IP"), base_url="http://host")
    client.get("/", headers=[*headers, ("X-Forwarded-Proto", "https")])
    address = seen["client"][0] if seen["client"] else ""
    assert address == ("203.0.113.7" if expected is None else expected)
    assert seen["scheme"] == "https"
