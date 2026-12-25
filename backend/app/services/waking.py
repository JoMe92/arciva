"""Wakes other computers that sleep, with the packet their network cards wait for."""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import socket
from collections.abc import Awaitable, Callable
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..db import SessionLocal
from . import helpers, leases, shared_work
from .leases import aware, now

logger = logging.getLogger("arciva.helpers")

_PORT = 9
#: One packet may get lost, and nobody answers it.
_TIMES = 3
LOOK_SECONDS = 60
#: Fewer photos are not worth starting a computer.
MANY = 20
#: It may be switched off for good, or somebody wants it to sleep.
AGAIN_AFTER = timedelta(minutes=15)


def _targets(address: str | None) -> list[str]:
    """Everybody in the own network, and in that where the computer was last seen."""
    targets = ["255.255.255.255"]
    try:
        last = ipaddress.IPv4Address(address or "")
    except ValueError:
        return targets
    # Never to the internet, where the address may be that of a router.
    if last.is_private and not last.is_loopback:
        network = ipaddress.IPv4Network(f"{last}/24", strict=False)
        targets.append(str(network.broadcast_address))
    return targets


def _send(hardware_address: str, address: str | None) -> None:
    card = bytes.fromhex(hardware_address.replace(":", ""))
    packet = b"\xff" * 6 + card * 16
    sent, problem = 0, None
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sender:
        sender.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        for target in _targets(address) * _TIMES:
            try:
                sent += bool(sender.sendto(packet, (target, _PORT)))
            except OSError as exc:
                problem = exc
    if not sent and problem:
        raise problem


async def wake(db: AsyncSession, helper: models.Helper) -> None:
    """Raises OSError if this server has no network. Whether it wakes shows later."""
    helper.woken_at = now()
    await db.commit()
    await asyncio.to_thread(_send, helper.hardware_address, helper.ip_address)
    logger.info("wake: helper=%s", helper.id)


async def _waiting_for(db: AsyncSession, helper: models.Helper) -> int:
    work = await db.scalars(
        select(models.HelperWork).where(
            models.HelperWork.helper_id == helper.id, models.HelperWork.enabled
        )
    )
    count = 0
    for one in list(work):
        kind = shared_work.KINDS.get(one.kind)
        if kind and await kind.is_possible():
            count += await leases.count_open(
                db, one.kind, kind.waiting, kind.subject, helper.id, most=MANY
            )
    return count


async def wake_who_is_needed() -> None:
    async with SessionLocal() as db:
        moment = now()
        for helper in list(await db.scalars(select(models.Helper))):
            seen, woken = aware(helper.last_seen_at), aware(helper.woken_at)
            if (
                not helper.wakes
                or not helper.hardware_address
                or helper.paused
                or not helpers.fits(helper.version, helper.source)
                or (seen and moment - seen < helpers.PRESENT)
                or (woken and moment - woken < AGAIN_AFTER)
            ):
                continue
            if await _waiting_for(db, helper) >= MANY:
                await wake(db, helper)


async def wake_forever(pause: Callable[[], Awaitable[None]]) -> None:
    while True:
        await asyncio.sleep(LOOK_SECONDS)
        try:
            # Not while photos arrive, whose number is only known afterwards.
            await pause()
            await wake_who_is_needed()
        except Exception:
            logger.exception("waking helpers: next attempt follows")
