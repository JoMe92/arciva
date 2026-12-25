"""What the storage at home asks this server for. See `services/home_orders.py`.

Every request is signed with a key that this server does not have. So whoever can read
all requests, such as a proxy that ends HTTPS, can still send none.
"""

from __future__ import annotations

import asyncio
import logging
import os
import secrets
import time
from collections.abc import AsyncIterator
from hashlib import sha256
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi import Path as PathParameter
from fastapi import Query, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..deps import get_settings
from ..middleware import MAX_CODE_BYTES
from ..services import (
    attempts,
    helpers,
    home_files,
    home_imports,
    home_orders,
    home_storage,
    identity,
    security_events,
    signed_requests,
)
from ..services.accounts import find_owner
from ..services.devices import address_of
from ..services.home_orders import PIECE_BYTES, Order
from ..version import VERSION

logger = logging.getLogger("arciva.home")

router = APIRouter(prefix="/v1/storage", tags=["storage at home"])

#: A request without work is answered after this time, and the storage asks again.
WAIT_SECONDS = 20.0
LOOK_SECONDS = 1.0
#: Everything but files is small.
_MOST_JSON = 16 * 1024
_CHUNK = 1024 * 1024

checker = signed_requests.Checker()


def _signature_of(request: Request) -> signed_requests.Signed:
    return signed_requests.read(
        request.headers, request.method, request.url.path, request.url.query
    )


def _refuse(exc: signed_requests.BadSignature) -> HTTPException:
    if isinstance(exc, signed_requests.WrongClock):
        return HTTPException(
            401,
            "The clocks of both computers differ too much.",
            headers={"X-Arciva-Time": str(int(time.time()))},
        )
    return HTTPException(401, "This storage is not connected.")


async def get_signed(
    request: Request, db: AsyncSession = Depends(get_db, scope="function")
) -> tuple[models.StorageAgent, signed_requests.Signed]:
    """Whose request it is. The content is not compared yet."""
    try:
        signed = _signature_of(request)
        agent = await db.get(models.StorageAgent, UUID(signed.key_id))
        if agent is None:
            raise signed_requests.BadSignature("nobody has this key")
        checker.check(signed, agent.public_key)
    except (signed_requests.BadSignature, ValueError) as exc:
        logger.warning("refused a request for the storage at home: %s", exc)
        wrong = signed_requests.BadSignature
        raise _refuse(exc if isinstance(exc, wrong) else wrong()) from exc
    return agent, signed


async def get_agent(
    request: Request,
    found: tuple[models.StorageAgent, signed_requests.Signed] = Depends(get_signed),
) -> models.StorageAgent:
    agent, signed = found
    if not secrets.compare_digest(sha256(await request.body()).digest(), signed.digest):
        raise HTTPException(401, "The content was changed on its way.")
    return agent


async def get_confirmed(
    agent: models.StorageAgent = Depends(get_agent),
) -> models.StorageAgent:
    if agent.confirmed_at is None:
        raise HTTPException(403, "The owner has not compared the words yet.")
    return agent


async def get_order(
    order_id: UUID, agent: models.StorageAgent = Depends(get_confirmed)
) -> Order:
    order = home_orders.held(order_id, agent.id)
    if order is None:
        raise HTTPException(409, "This order does not exist any more.")
    return order


@router.post(
    "/connect",
    response_model=schemas.StorageLogin,
    status_code=201,
    max_body_size=MAX_CODE_BYTES,
)
async def connect(
    body: schemas.StorageConnect,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.StorageLogin:
    """The code from the settings, and a key instead of a password."""
    address = attempts.network_of(address_of(request))
    attempts.all_helper_codes.check("all")
    attempts.helper_codes.count(address)
    if not (home_storage.OLDEST_PROTOCOL <= body.protocol <= home_storage.PROTOCOL):
        raise HTTPException(400, f"Another version is needed there: {VERSION}.")
    try:
        signed = _signature_of(request)
        # Whoever sends the key has to have its other part as well.
        checker.check(signed, body.public_key)
        if signed.digest != sha256(await request.body()).digest():
            raise signed_requests.BadSignature("another content")
        agent = await home_storage.connect(db, body, address_of(request))
    except signed_requests.BadSignature as exc:
        raise _refuse(exc) from exc
    except ValueError as exc:
        raise HTTPException(400, "This is no key.") from exc
    except helpers.CodeRefused as exc:
        await db.rollback()
        attempts.all_helper_codes.count("all")
        raise HTTPException(
            400, "This code is wrong or too old. Ask the server for a new one."
        ) from exc
    except home_storage.Refused as exc:
        # The code stays valid for another attempt.
        await db.rollback()
        raise HTTPException(409, str(exc)) from exc
    security_events.record(
        db,
        "storage_connected",
        user=await find_owner(db),
        request=request,
        detail=agent.name,
    )
    await db.commit()
    attempts.helper_codes.forget(address)
    home_orders.book.forget(agent.id)
    return schemas.StorageLogin(
        id=agent.id,
        name=agent.name,
        identity=identity.public_key(get_settings().secret_key),
        number=agent.number,
    )


@router.post("/number", status_code=204, max_body_size=_MOST_JSON)
async def take_number(
    body: schemas.StorageNumber,
    agent: models.StorageAgent = Depends(get_agent),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> Response:
    """Shown last, so that nobody in between could choose keys that fit."""
    try:
        home_storage.show_number(agent, body.number)
    except home_storage.Refused as exc:
        raise HTTPException(409, str(exc)) from exc
    await db.commit()
    return Response(status_code=204)


@router.post("/hello", response_model=schemas.StorageWelcome, max_body_size=_MOST_JSON)
async def hello(
    body: schemas.StorageHello,
    request: Request,
    agent: models.StorageAgent = Depends(get_agent),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.StorageWelcome:
    """After each start there. What it was asked for before is over."""
    if body.folder_mark != agent.folder_mark:
        raise HTTPException(409, "This is another folder than before.")
    home_orders.book.forget(agent.id)
    agent.version, agent.system = body.version, body.system
    await home_storage.note_seen(
        db, agent, address_of(request), body.status.model_dump()
    )
    await db.commit()
    oldest, newest = home_storage.OLDEST_PROTOCOL, home_storage.PROTOCOL
    return schemas.StorageWelcome(
        version=VERSION,
        protocol=min(newest, body.protocol),
        fits=oldest <= body.protocol,
        confirmed=agent.confirmed_at is not None,
    )


@router.post("/next", response_model=schemas.StorageOrder, max_body_size=_MOST_JSON)
async def next_order(
    body: schemas.StorageAsk,
    request: Request,
    agent: models.StorageAgent = Depends(get_confirmed),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.StorageOrder:
    """The next order, or an empty answer after a while."""
    end, agent_id = time.monotonic() + WAIT_SECONDS, agent.id
    home_orders.book.drop_lost(agent_id, body.works_on)
    accepts = set(body.accepts) & set(home_orders.KINDS)
    await home_storage.note_seen(
        db, agent, address_of(request), body.status.model_dump()
    )
    while True:
        agent = await db.get(models.StorageAgent, agent_id, populate_existing=True)
        if agent is None or agent.confirmed_at is None:
            raise HTTPException(401, "This storage is not connected.")
        order = await home_orders.next_order(db, agent, accepts)
        if order:
            return schemas.StorageOrder(**home_orders.signed(order))
        # Nobody else needs to wait for this connection to the database.
        await db.commit()
        if time.monotonic() + LOOK_SECONDS > end or await request.is_disconnected():
            return schemas.StorageOrder()
        await asyncio.sleep(LOOK_SECONDS)


def _read_piece(path: Path, offset: int) -> list[bytes]:
    with path.open("rb") as file:
        file.seek(offset)
        return [file.read(PIECE_BYTES)]


@router.get("/orders/{order_id}/content")
async def send_piece(
    file: int = Query(default=0, ge=0),
    offset: int = Query(default=0, ge=0),
    order: Order = Depends(get_order),
) -> StreamingResponse:
    """A piece of what the order is about. The end of the file gives a shorter one."""
    if file >= len(order.files):
        raise HTTPException(404, "There is no such file for this order.")
    home_orders.extend(order)
    try:
        pieces = await asyncio.to_thread(_read_piece, order.files[file], offset)
    except FileNotFoundError as exc:
        # Moved or deleted in the meantime. Then there is another order.
        raise HTTPException(409, "This order does not exist any more.") from exc
    return StreamingResponse(iter(pieces), media_type="application/octet-stream")


async def _limited(chunks: AsyncIterator[bytes], most: int = PIECE_BYTES) -> bytes:
    data = bytearray()
    async for chunk in chunks:
        data += chunk
        if len(data) > most:
            raise HTTPException(413, "This piece is too large.")
    return bytes(data)


@router.put(
    "/orders/{order_id}/content", status_code=204, max_body_size=PIECE_BYTES + 1
)
async def take_piece(
    order_id: UUID,
    request: Request,
    offset: int = Query(ge=0),
    found: tuple[models.StorageAgent, signed_requests.Signed] = Depends(get_signed),
) -> Response:
    """A piece of an original that somebody here waits for."""
    agent, signed = found
    order = home_orders.held(order_id, agent.id) if agent.confirmed_at else None
    if order is None or order.kind != home_orders.READ:
        raise HTTPException(409, "This order does not exist any more.")
    data = await _limited(request.stream())
    if sha256(data).digest() != signed.digest:
        raise HTTPException(401, "The content was changed on its way.")
    if offset + len(data) > order.details["size"]:
        raise HTTPException(413, "This is more than the original has.")

    def write() -> int:
        path = home_orders.part_of(order)
        with path.open("ab") as file:
            there = file.seek(0, os.SEEK_END)
            if there == offset:
                file.write(data)
            return there

    there = await asyncio.to_thread(write)
    # Only the answer got lost, or a piece did.
    if there != offset and there != offset + len(data):
        raise HTTPException(409, "Another piece was expected.")
    home_orders.extend(order)
    return Response(status_code=204)


@router.post(
    "/orders/{order_id}/done",
    response_model=schemas.StorageHeard,
    max_body_size=_MOST_JSON,
)
async def finish(
    body: schemas.StorageAnswer,
    order: Order = Depends(get_order),
    agent: models.StorageAgent = Depends(get_confirmed),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.StorageHeard:
    problem = await home_orders.finish(db, agent, order, body.model_dump())
    return schemas.StorageHeard(problem=problem)


@router.post(
    "/incoming",
    response_model=schemas.SignedAnswer,
    max_body_size=home_imports.MOST_READING_BYTES,
)
async def look_at_incoming(
    body: schemas.IncomingPhoto,
    agent: models.StorageAgent = Depends(get_confirmed),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.SignedAnswer:
    """A photo that somebody has copied to the storage. Asked twice: first whether it is
    new, then with its reading, once its pictures are here."""
    # Not known any more after a rollback.
    agent_id = agent.id
    try:
        answer = await home_imports.look_at(db, agent, body)
    except home_imports.NotTaken as exc:
        await db.rollback()
        answer = schemas.IncomingAnswer(state="refused", reason=str(exc))
    return home_imports.signed(agent_id, body, answer)


@router.put(
    "/incoming/{digest}/{name}",
    status_code=204,
    max_body_size=home_imports.MOST_PICTURE_BYTES + 1,
)
async def take_picture(
    request: Request,
    digest: str = PathParameter(pattern=r"^[0-9a-f]{64}$"),
    name: str = PathParameter(max_length=40),
    found: tuple[models.StorageAgent, signed_requests.Signed] = Depends(get_signed),
) -> Response:
    agent, signed = found
    if agent.confirmed_at is None:
        raise HTTPException(403, "The owner has not compared the words yet.")
    data = await _limited(request.stream(), home_imports.MOST_PICTURE_BYTES)
    if sha256(data).digest() != signed.digest:
        raise HTTPException(401, "The content was changed on its way.")
    try:
        place = await asyncio.to_thread(home_imports.picture_place, digest, name)
    except home_imports.NotTaken as exc:
        raise HTTPException(404, str(exc)) from exc
    await asyncio.to_thread(place.write_bytes, data)
    return Response(status_code=204)


@router.post(
    "/incoming/stored", response_model=schemas.StorageHeard, max_body_size=_MOST_JSON
)
async def note_incoming(
    body: schemas.IncomingStored,
    agent: models.StorageAgent = Depends(get_confirmed),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.StorageHeard:
    """The photo has the place that this server has chosen."""
    try:
        await home_imports.stored(db, agent, body)
    except home_imports.NotTaken as exc:
        return schemas.StorageHeard(problem=str(exc))
    return schemas.StorageHeard(problem=None)


@router.delete("/me", status_code=204)
async def disconnect(
    request: Request,
    agent: models.StorageAgent = Depends(get_agent),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> Response:
    """Somebody at home has ended the connection. What is known about the files stays,
    so that the folder can be connected again."""
    security_events.record(
        db,
        "storage_stopped",
        user=await find_owner(db),
        request=request,
        detail=agent.name,
    )
    agent.last_seen_at = None
    agent.confirmed_at = None
    # Nobody has the other part of this one.
    agent.public_key = ""
    await db.commit()
    home_orders.book.forget(agent.id)
    if agent.is_main:
        home_files.note_gone(home_orders.PosixStorage.from_env())
    return Response(status_code=204)
