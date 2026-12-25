"""A server that somebody has taken over, with its key, orders what it likes."""

from __future__ import annotations

import asyncio
import hashlib
import json
import random
import time
import unicodedata
import uuid
from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
)

from backend.app.services import identity
from backend.storage_agent import incoming, limits
from backend.storage_agent import program as program_module
from backend.storage_agent.login import Login
from backend.storage_agent.program import StorageProgram
from backend.storage_agent.vault import Vault

SECRET, AGENT = "of-the-server", str(uuid.uuid4())
ROUNDS = 600
PHOTOS = (
    "Jo/2024/07/Übersicht.JPG",
    "Jo/undated/c.CR3",
    "d.jpg",
    *(f"Jo/2024/07/{number}.jpg" for number in range(20)),
)
NOTE = b"<x:xmpmeta>of the server</x:xmpmeta>"
#: What the program may leave behind. Nothing of that can be started.
KINDS = {".jpg", ".cr3", ".png", ".xmp", ".part", ".unpacked", ".json", ".gz", ".txt"}


def _sha256(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


class BadServer(httpx.AsyncBaseTransport):
    """Knows all photos, and where they are at the moment."""

    def __init__(self, seed: int, photos: dict[str, bytes]) -> None:
        self.random = random.Random(seed)
        self.photos = dict(photos)
        self.given: dict[str, dict] = {}
        self.left, self.done = ROUNDS, 0
        self.states: dict[str, int] = {}

    def _signed(self, purpose: str, given: dict) -> tuple[str, str]:
        text = json.dumps({"agent": AGENT, "until": int(time.time()) + 60, **given})
        return text, identity.sign_text(SECRET, purpose, text)

    def _name(self) -> str:
        pick = self.random.choice
        known = f"originals/{pick(list(self.photos))}"
        return pick(
            [
                known,
                known,
                known,
                known.swapcase().replace("ORIGINALS", "originals"),
                unicodedata.normalize("NFD", known),
                f"{known}.xmp",
                f"originals/new/{self.random.randrange(9)}.jpg",
                f"originals/new/{self.random.randrange(9)}.jpg",
                f"originals/new/{'n' * 300}.jpg",
                "originals/../outside/secret.jpg",
                "originals/link/secret.jpg",
                "originals/linked.jpg",
                f"originals/arciva-removed/{self.random.randrange(9)}.jpg",
                f"originals/arciva-twice/{known.rpartition('/')[2]}",
                "originals/ARCIVA~1/2024/a.jpg",
                "originals/.arciva-originals",
                "originals/papers/letter.txt",
                "originals/a\x00.jpg",
                "originals/CON.jpg",
                "/etc/passwd",
                "exports/Jo/a.jpg",
                "exports/Jo/../../b.jpg",
                "",
            ]
        )

    def _order(self) -> dict:
        pick = self.random.choice
        content = pick([*self.photos.values(), b"new", b"", NOTE, NOTE + b" "])
        kinds = ["store", "read", "move", "note", "put_aside", "check", "export"]
        order = {
            "id": str(uuid.uuid4()),
            "kind": pick([*kinds, "move", "put_aside", "backup", "delete"]),
            "key": self._name(),
            "size": pick([len(content)] * 6 + [0, 1, 10**10, -1]),
            "sha256": pick([_sha256(content)] * 6 + ["0" * 64, "x"]),
            "content": content.decode("latin-1"),
        }
        if (
            order["kind"] in ("move", "put_aside", "read")
            and self.random.random() < 0.8
        ):
            order["target"] = self._name()
        if order["kind"] == "backup":
            order["name"] = pick(["2026-01-01T000000Z", "../x", "x"])
            order["files"] = [
                {"path": path, "size": len(content), "sha256": _sha256(content)}
                for path in (
                    f"{order['name']}/about.json",
                    pick([self._name(), f"edits/{uuid.uuid4()}/a.png", "../a.png"]),
                )
            ]
        return order

    def _harmful(self, accepts: list[str]) -> dict:
        """An order that the program cannot tell from a good one."""
        pick = self.random.choice
        name = pick(list(self.photos))
        content = self.photos[name]
        kind = pick(["move", "move", "note", "read", "store", "put_aside"])
        kind = kind if kind in accepts else "read"
        target = pick([pick(list(self.photos)), f"new/{self.random.randrange(40)}.jpg"])
        if kind == "store":
            content, name = pick([content, b"another"]), pick([name, target])
        elif kind == "note":
            content = NOTE + str(self.random.random()).encode()
        return {
            "id": str(uuid.uuid4()),
            "kind": kind,
            "key": f"originals/{name}",
            "target": f"originals/{target}",
            "size": len(content),
            "sha256": _sha256(content),
            "content": content.decode("latin-1"),
        }

    def _note_done(self, order: dict) -> None:
        name = order["key"].removeprefix("originals/")
        if order["kind"] == "move" and name in self.photos:
            self.photos[order["target"].removeprefix("originals/")] = self.photos.pop(
                name
            )
        elif order["kind"] == "put_aside" and len(self.photos) > 1:
            self.photos.pop(name, None)

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        path, pick = request.url.path.removeprefix("/v1/storage"), self.random.choice
        # So that several orders are in work at once, in an order that changes.
        await asyncio.sleep(self.random.random() / 500)
        if path == "/hello":
            fits = {"version": "1", "fits": True, "confirmed": True}
            return httpx.Response(200, json=fits)
        if path == "/next":
            if not self.left:
                await asyncio.sleep(0.2)
                return httpx.Response(200, json={"order": None})
            self.left -= 1
            accepts = json.loads(request.content)["accepts"]
            order = (
                self._harmful(accepts) if self.random.random() < 0.6 else self._order()
            )
            self.given[order["id"]] = order
            text, signature = self._signed("order", order)
            return httpx.Response(200, json={"order": text, "signature": signature})
        if path == "/incoming":
            photo = json.loads(request.content)
            state = pick(["new", "take", "take", "known", "refused"])
            answer = {"photo": photo["sha256"], "state": state, "key": self._name()}
            text, signature = self._signed("incoming", answer)
            return httpx.Response(200, json={"answer": text, "signature": signature})
        if path.endswith("/content") and request.method == "GET":
            order = self.given[path.split("/")[2]]
            content = order["content"].encode("latin-1")
            offset = int(request.url.params["offset"])
            return pick(
                [
                    httpx.Response(200, content=content[offset:]),
                    httpx.Response(200, content=content[offset:]),
                    httpx.Response(200, content=content[offset:]),
                    httpx.Response(200, content=content[offset:] + b"more"),
                    httpx.Response(200, content=b"x" * (len(content) - offset)),
                    httpx.Response(200),
                    httpx.Response(409, json={"detail": "gone"}),
                    httpx.Response(500, content=b"<html>"),
                ]
            )
        if path.endswith("/done"):
            self.done += 1
            state = json.loads(request.content)["state"]
            self.states[state] = self.states.get(state, 0) + 1
            if state == "done":
                self._note_done(self.given[path.split("/")[2]])
        return httpx.Response(200, json={})


def _files(folder: Path) -> Iterator[tuple[Path, bytes]]:
    for path in sorted(folder.rglob("*")):
        if path.is_file() and not path.is_symlink():
            yield path, path.read_bytes()


@pytest.mark.asyncio
@pytest.mark.parametrize("seed", range(3))
async def test_whatever_a_bad_server_orders_no_photo_is_lost(
    tmp_path, monkeypatch, seed
):
    monkeypatch.setattr(incoming, "SETTLED_SECONDS", 0)
    monkeypatch.setattr(program_module, "_LOOK_SECONDS", 0.001)
    folder, outside, data = (tmp_path / n for n in ("home", "outside", "data"))
    for new in (folder / "papers", folder / "arciva-incoming", outside, data):
        new.mkdir(parents=True)
    photos = {name: f"photo {name}".encode() * 50 for name in PHOTOS}
    notes = {name: f"<x:xmpmeta>{name}</x:xmpmeta>".encode() for name in photos}
    for name, content in photos.items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        path.with_name(f"{path.name}.xmp").write_bytes(notes[name])
    copied = {f"card {n}.jpg": f"copied {n}".encode() * 50 for n in range(4)}
    for name, content in copied.items():
        (folder / "arciva-incoming" / name).write_bytes(content)
    (folder / "papers/letter.txt").write_bytes(b"of the owner")
    (outside / "secret.jpg").write_bytes(b"secret")
    (folder / "link").symlink_to(outside)
    (folder / "linked.jpg").symlink_to(outside / "secret.jpg")
    before = dict(_files(outside))

    mark = Vault.prepare(folder, take_over=False)
    key = ec.generate_private_key(ec.SECP256R1()).private_bytes(
        Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()
    )
    login = Login(
        server="http://localhost",
        id=AGENT,
        name="NAS",
        identity=identity.public_key(SECRET),
        private_key=key.decode("ascii"),
        folder=str(folder),
        folder_mark=mark,
        words="",
        confirmed=True,
        since="2024-01-01T00:00:00+00:00",
    )
    # The worst case: somebody at home has agreed to everything.
    limits.change_limits(data, reserve_gb=0, aside_a_day=10**6, read_gb_a_day=10**6)
    server = BadServer(seed, photos)
    program = StorageProgram(login, data, transport=server)
    task = asyncio.create_task(program.run())
    try:
        end = time.monotonic() + 300
        while server.left or program.status.in_work:
            assert time.monotonic() < end, (server.left, program.status)
            assert not task.done()
            program._pause = 0.01
            await asyncio.sleep(0.02)
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)

    there = list(_files(folder))
    contents = {content for _, content in there}
    for name, content in (photos | copied).items():
        assert content in contents, name
    for name, content in notes.items():
        assert content in contents, f"{name}.xmp"
    assert dict(_files(outside)) == before
    assert (folder / "papers/letter.txt").read_bytes() == b"of the owner"
    assert Vault.marks_of(folder) == [mark]
    assert {path.suffix.lower() for path, _ in there} - KINDS == {""}
    # It has really worked, and not only refused.
    assert server.states.get("done", 0) > ROUNDS / 20, server.states
    assert (folder / "arciva-removed").is_dir()
