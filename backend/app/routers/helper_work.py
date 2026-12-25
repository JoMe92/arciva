"""What another computer asks this server for, once it is connected as a helper.

None of these requests uses the login of a user. See `services/helpers.py`.
"""

from __future__ import annotations

import asyncio
import logging
import time
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..deps import get_settings
from ..middleware import STREAMED
from ..services import (
    attempts,
    helpers,
    identity,
    leases,
    security_events,
    shared_work,
)
from ..services.devices import address_of
from ..services.leases import Held
from ..services.accounts import find_owner
from ..version import VERSION

logger = logging.getLogger("arciva.helpers")

router = APIRouter(prefix="/v1/helper", tags=["helper"])

#: A request without work is answered after this time, and the helper asks again.
WAIT_SECONDS = 20.0
LOOK_SECONDS = 1.0


async def get_helper(
    request: Request, db: AsyncSession = Depends(get_db, scope="function")
) -> models.Helper:
    helper = await helpers.who_is(db, request.headers.get("authorization"))
    if helper is None:
        raise HTTPException(401, "This computer is not connected any more.")
    await helpers.note_seen(db, helper, address_of(request))
    return helper


async def get_held(
    lease_id: UUID,
    helper: models.Helper = Depends(get_helper),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> Held:
    held = await leases.find(db, lease_id, helper.id)
    if held is None:
        raise HTTPException(409, "Somebody else has this work now.")
    return held


@router.post("/connect", response_model=schemas.HelperLogin, status_code=201)
async def connect(
    body: schemas.HelperConnect,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.HelperLogin:
    """The code from the settings becomes a login of its own."""
    address = attempts.network_of(address_of(request))
    attempts.all_helper_codes.check("all")
    attempts.helper_codes.count(address)
    try:
        helper, token = await helpers.connect(
            db, body.code, body.name, address_of(request)
        )
    except helpers.CodeRefused as exc:
        await db.rollback()
        attempts.all_helper_codes.count("all")
        raise HTTPException(
            400, "This code is wrong or too old. Ask the server for a new one."
        ) from exc
    helper.version, helper.source = body.version, body.source
    helper.system = body.system
    security_events.record(
        db,
        "helper_connected",
        user=await find_owner(db),
        request=request,
        detail=helper.name,
    )
    await db.commit()
    attempts.helper_codes.forget(address)
    return schemas.HelperLogin(
        id=helper.id,
        name=helper.name,
        token=token,
        identity=identity.public_key(get_settings().secret_key),
    )


@router.post("/hello", response_model=schemas.HelperWelcome)
async def hello(
    body: schemas.HelperHello,
    helper: models.Helper = Depends(get_helper),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.HelperWelcome:
    """After each start of a helper. What it did before is over."""
    await leases.end_all_of(db, helper.id)
    helper.version, helper.source = body.version, body.source
    helper.system = body.system
    helper.hardware_address = body.hardware_address
    await helpers.add_missing_kinds(db, helper)
    await db.commit()
    return schemas.HelperWelcome(
        name=helper.name,
        version=VERSION,
        fits=helpers.fits(body.version, body.source)
        and body.protocol == helpers.PROTOCOL,
        max_megapixels=get_settings().max_megapixels,
        renew_seconds=leases.RENEW_SECONDS,
    )


@router.post("/bye", status_code=204)
async def bye(
    helper: models.Helper = Depends(get_helper),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> Response:
    await helpers.note_gone(db, helper)
    return Response(status_code=204)


@router.delete("/me", status_code=204)
async def disconnect(
    request: Request,
    helper: models.Helper = Depends(get_helper),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> Response:
    """Somebody has ended the connection at the other computer."""
    security_events.record(
        db,
        "helper_removed",
        user=await find_owner(db),
        request=request,
        detail=helper.name,
    )
    await helpers.remove(db, helper)
    await db.commit()
    return Response(status_code=204)


@router.post("/claim", response_model=schemas.HelperClaim)
async def claim(
    body: schemas.HelperClaimIn,
    request: Request,
    helper: models.Helper = Depends(get_helper),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.HelperClaim:
    """The next work, or an empty answer after a while."""
    if body.kind not in shared_work.KINDS:
        raise HTTPException(400, "This server does not know this kind of work.")
    end, noted = time.monotonic() + WAIT_SECONDS, float("-inf")
    while True:
        await db.refresh(helper)
        refusal = await helpers.may_work(db, helper, body.kind)
        if refusal:
            return schemas.HelperClaim(
                refused=refusal.reason, retry_seconds=refusal.seconds
            )
        if time.monotonic() - noted > 10:
            noted = time.monotonic()
            await helpers.note_asked(db, helper, body.kind)
            await helpers.note_seen(db, helper, address_of(request))
        found = await shared_work.hand_out(db, body.kind, helper.id)
        if found:
            held, task = found
            return schemas.HelperClaim(
                work=schemas.HelperTask(
                    id=held.id,
                    kind=held.kind,
                    details=task.details,
                    files=sorted(task.files),
                    original_at_home=await shared_work.original_at_home(db, held, task),
                )
            )
        # Nobody else needs to wait for this connection to the database.
        await db.commit()
        if time.monotonic() + LOOK_SECONDS > end or await request.is_disconnected():
            return schemas.HelperClaim()
        await asyncio.sleep(LOOK_SECONDS)


@router.get("/work/{lease_id}/files/{name}")
async def send_file(
    name: str,
    held: Held = Depends(get_held),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> FileResponse:
    path = await shared_work.input_file(db, held, name)
    if path is None or not await asyncio.to_thread(path.is_file):
        raise HTTPException(404, "There is no such file for this work.")
    return FileResponse(path, media_type="application/octet-stream")


@router.post("/work/{lease_id}/renew", status_code=204)
async def renew(
    held: Held = Depends(get_held),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> Response:
    if not await leases.renew(db, held.id):
        raise HTTPException(409, "Somebody else has this work now.")
    return Response(status_code=204)


@router.put("/work/{lease_id}/files/{name}", status_code=204, max_body_size=STREAMED)
async def take_file(
    name: str, request: Request, held: Held = Depends(get_held)
) -> Response:
    if name not in shared_work.KINDS[held.kind].results:
        raise HTTPException(400, "This file does not belong to this work.")
    folder = shared_work.folder_of(held.id)
    await asyncio.to_thread(folder.mkdir, parents=True, exist_ok=True)
    size = 0
    with (folder / name).open("wb") as file:
        async for part in request.stream():
            size += len(part)
            if size > shared_work.MAX_FILE_BYTES:
                raise HTTPException(413, "This file is too large.")
            await asyncio.to_thread(file.write, part)
    return Response(status_code=204)


@router.post("/work/{lease_id}/finish", response_model=schemas.HelperFinished)
async def finish(
    body: schemas.HelperFinish,
    held: Held = Depends(get_held),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.HelperFinished:
    try:
        if body.state == "back":
            await leases.give_back(db, held)
            return schemas.HelperFinished(stored=False)
        reason = body.reason or "It did not say why."
        if body.state == "done":
            # What follows has a transaction of its own.
            await db.close()
            try:
                return schemas.HelperFinished(
                    stored=await shared_work.take_result(held, body.answer)
                )
            except shared_work.WrongResult as exc:
                reason = str(exc)
            except Exception:
                # Not its fault, but the same would happen again and again.
                logger.exception("finish: %s not stored", held.kind)
                reason = "The server could not store the result."
        await leases.fail(db, held, reason)
        return schemas.HelperFinished(stored=False)
    finally:
        await asyncio.to_thread(shared_work.delete_files, held.id)
