"""Waking helpers, and the address that is needed for it."""

from __future__ import annotations

import asyncio
import re
import socket
from datetime import timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import update

from backend.app import models
from backend.app.services import helpers, leases, shared_work, waking
from backend.helper import hardware

from test_accounts import _login, account, browser, owner  # noqa: F401
from test_helpers import PROGRAM, connect, only_own_work  # noqa: F401
from test_image_pipeline import add_photo  # noqa: F401

CARD = "02:00:5e:10:00:01"


@pytest.fixture
def packets(monkeypatch, TestSessionLocal):
    sent = []

    class Socket:
        def __init__(self, *_):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def setsockopt(self, *_):
            pass

        def sendto(self, packet, target):
            sent.append((packet, target))
            return len(packet)

    # Only there, as the loop of the test needs real ones.
    names = ("AF_INET", "SOCK_DGRAM", "SOL_SOCKET", "SO_BROADCAST")
    values = {name: getattr(socket, name) for name in names}
    monkeypatch.setattr(waking, "socket", SimpleNamespace(socket=Socket, **values))
    monkeypatch.setattr(waking, "SessionLocal", TestSessionLocal)
    return sent


async def _hello(client, **extra) -> None:
    body = {**PROGRAM, "protocol": helpers.PROTOCOL, **extra}
    assert (await client.post("/v1/helper/hello", json=body)).status_code == 200


async def _only(owner) -> dict:  # noqa: F811
    [helper] = (await owner.get("/v1/helpers")).json()["helpers"]
    return helper


@pytest.mark.asyncio
async def test_the_owner_wakes_it(
    owner, connect, packets, account, browser  # noqa: F811
):
    client = await connect()
    await _hello(client)
    helper = await _only(owner)
    assert (helper["can_be_woken"], helper["wakes"]) == (False, False)
    url = f"/v1/helpers/{helper['id']}"
    assert (await owner.post(f"{url}/wake")).status_code == 409

    await _hello(client, hardware_address=CARD)
    assert (await owner.post(f"{url}/wake")).status_code == 202
    packet, target = packets[0]
    assert packet == b"\xff" * 6 + bytes.fromhex(CARD.replace(":", "")) * 16
    assert target == ("255.255.255.255", 9)
    helper = await _only(owner)
    assert helper["can_be_woken"] and helper["woken_at"]
    # Nobody but the owner.
    other = browser()
    assert (await _login(other, account)).status_code == 200
    assert (await other.post(f"{url}/wake")).status_code == 403
    assert (await client.post(f"{url}/wake")).status_code == 401


@pytest.mark.parametrize("wrong", ["", "02:00:5e", "zz:00:5e:10:00:01", CARD + ":00"])
@pytest.mark.asyncio
async def test_only_addresses_are_stored(connect, wrong):  # noqa: F811
    client = await connect()
    body = {**PROGRAM, "protocol": helpers.PROTOCOL, "hardware_address": wrong}
    assert (await client.post("/v1/helper/hello", json=body)).status_code == 422


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        ("192.168.1.7", ["255.255.255.255", "192.168.1.255"]),
        # Not to others on the internet.
        ("203.0.114.9", ["255.255.255.255"]),
        ("127.0.0.1", ["255.255.255.255"]),
        ("fe80::1", ["255.255.255.255"]),
        (None, ["255.255.255.255"]),
    ],
)
def test_where_it_is_sent(address, expected):
    assert waking._targets(address) == expected


@pytest.mark.asyncio
async def test_only_woken_when_it_is_needed_and_allowed(
    owner, connect, packets, monkeypatch, TestSessionLocal  # noqa: F811
):
    client = await connect()
    await _hello(client, hardware_address=CARD)
    helper = await _only(owner)
    waiting = 0

    async def count(_, kind, *__, **___):
        return waiting if kind == helpers.DEVELOP else 0

    monkeypatch.setattr(leases, "count_open", count)

    async def set_to(**values) -> None:
        async with TestSessionLocal() as db:
            await db.execute(update(models.Helper).values(**values))
            await db.commit()

    async def is_woken() -> bool:
        packets.clear()
        await waking.wake_who_is_needed()
        return bool(packets)

    long_ago = leases.now() - timedelta(hours=1)
    await set_to(last_seen_at=long_ago)
    waiting = waking.MANY
    assert not await is_woken()
    url = f"/v1/helpers/{helper['id']}"
    assert (await owner.patch(url, json={"wakes": True})).status_code == 204
    waiting = waking.MANY - 1
    assert not await is_woken()
    waiting = waking.MANY
    assert await is_woken()
    # It needs a while to start.
    assert not await is_woken()
    await set_to(woken_at=long_ago)
    assert await is_woken()
    for reason in (
        {"last_seen_at": leases.now()},
        {"last_seen_at": long_ago, "paused": True},
        {"paused": False, "version": "0.1.0"},
    ):
        await set_to(woken_at=long_ago, **reason)
        assert not await is_woken(), reason


@pytest.mark.asyncio
async def test_it_looks_again_and_again(monkeypatch):
    looks: asyncio.Queue[None] = asyncio.Queue()

    async def look():
        looks.put_nowait(None)

    monkeypatch.setattr(waking, "wake_who_is_needed", look)
    monkeypatch.setattr(waking, "LOOK_SECONDS", 0)
    quiet = False
    loop = asyncio.create_task(waking.wake_forever(lambda: quiet))
    await asyncio.sleep(0.05)
    assert looks.empty()
    quiet = True
    for _ in range(2):
        await asyncio.wait_for(looks.get(), 5)
    loop.cancel()


@pytest.mark.asyncio
async def test_what_waits_is_counted(
    add_photo, only_own_work, TestSessionLocal  # noqa: F811
):
    from test_fast_import import _raw

    kind = shared_work.KINDS[helpers.DEVELOP]

    async def count(most: int) -> int:
        async with TestSessionLocal() as db:
            return await leases.count_open(
                db, helpers.DEVELOP, kind.waiting, kind.subject, None, most=most
            )

    before = await count(1000)
    for gray in (0.21, 0.22):
        photo = await add_photo(_raw(gray), "a.DNG")
        only_own_work.append(photo.id)
        async with TestSessionLocal() as db:
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == photo.id)
                .values(developed=False, status=models.AssetStatus.READY)
            )
            await db.commit()
    assert await count(1000) == before + 2
    assert await count(1) == 1


def test_own_address():
    assert hardware.hardware_address("http://127.0.0.1:8000") is None
    assert hardware.hardware_address("http://nowhere.invalid") is None
    found = hardware.hardware_address("http://192.0.2.1")
    assert found is None or re.fullmatch(r"([0-9a-f]{2}:){5}[0-9a-f]{2}", found)
