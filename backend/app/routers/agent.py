"""The chats in which an assistant operates Arciva for the user."""

from __future__ import annotations

from collections.abc import AsyncIterator
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..middleware import STREAMED
from ..security import get_current_user, session_cookie
from ..services import agent, agent_chats, agent_pictures
from .ai import _require_enabled

router = APIRouter(prefix="/v1/agent", tags=["agent"])


async def _own_turn(
    turn_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.AgentTurn:
    row = await db.get(models.AgentTurn, turn_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(404, "There is no such request.")
    return row


async def _own_chat(
    chat_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.AgentChat:
    try:
        return await agent_chats.find(db, user.id, chat_id)
    except agent_chats.Gone as exc:
        raise HTTPException(404, str(exc)) from exc


@router.get("/chats", response_model=schemas.AgentChats)
async def list_chats(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AgentChats:
    """All chats of the account, with those in the archive, the last used one first."""
    return await agent.list_chats(db, user.id)


@router.get("/chats/{chat_id}/turns", response_model=schemas.AgentChat)
async def list_turns_of(
    chat: models.AgentChat = Depends(_own_chat),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.AgentChat:
    return await agent.list_turns(db, chat)


@router.patch("/chats/{chat_id}", response_model=schemas.AgentChatOut)
async def change_chat(
    body: schemas.AgentChatChange,
    chat: models.AgentChat = Depends(_own_chat),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.AgentChatOut:
    """Renames a chat, puts it into a project or the archive, or takes it out again."""
    try:
        await agent_chats.change(db, chat, body)
    except agent_chats.Gone as exc:
        raise HTTPException(404, str(exc)) from exc
    return await agent_chats.shown(db, chat)


@router.delete("/chats/{chat_id}", status_code=204)
async def delete_chat(
    chat: models.AgentChat = Depends(_own_chat),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Deletes a chat. What it changed stays, and can no longer be taken back here."""
    try:
        await agent.remove_chat(db, chat)
    except agent.Busy as exc:
        raise HTTPException(409, str(exc)) from exc


@router.get("/turns", response_model=schemas.AgentChat)
async def list_turns(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AgentChat:
    """The chat that was used last, for pages that know only one."""
    return await agent.list_turns(db, await agent_chats.latest(db, user.id))


@router.post("/turns", response_model=schemas.AgentTurnOut, status_code=202)
async def ask(
    body: schemas.AgentRequest,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AgentTurnOut:
    """Starts to work on a request. It goes on if the page is closed.

    A request that is sent again with the same id is not started again.
    """
    await _require_enabled(db, user)
    if body.id and (known := await db.get(models.AgentTurn, body.id)):
        if known.user_id != user.id:
            raise HTTPException(409, "Please write this request again.")
        return agent.out(known)
    for picture in body.pictures:
        if not agent_pictures.find(user.id, picture):
            raise HTTPException(404, "Please attach the picture again.")
    cookie = session_cookie(request)
    try:
        return agent.out(await agent.start(db, user.id, body, request.app, cookie))
    except agent.Busy as exc:
        raise HTTPException(409, str(exc)) from exc


@router.post(
    "/pictures",
    response_model=schemas.AgentPicture,
    status_code=201,
    max_body_size=STREAMED,
)
async def add_picture(
    request: Request,
    chat_id: UUID | None = None,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AgentPicture:
    """Takes an example picture for a chat, which goes with it. The body is the file
    itself. The chat may begin only with the request the picture is for."""
    await _require_enabled(db, user)
    chat = models.AgentChat
    chats = list(await db.scalars(select(chat.id).where(chat.user_id == user.id)))
    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > agent_pictures.MAX_BYTES:
            raise HTTPException(413, "This picture is too large.")
    try:
        saved = await run_in_threadpool(
            agent_pictures.save, user.id, bytes(data), chat_id
        )
    except agent_pictures.Unusable as exc:
        raise HTTPException(422, str(exc)) from exc
    await run_in_threadpool(agent_pictures.forget_unsent, user.id, chats)
    return schemas.AgentPicture(id=saved)


@router.get("/pictures/{picture_id}", response_class=FileResponse)
async def get_picture(
    picture_id: UUID, user: models.User = Depends(get_current_user)
) -> FileResponse:
    path = agent_pictures.find(user.id, picture_id)
    if not path:
        raise HTTPException(404, "There is no such picture.")
    headers = {"Cache-Control": "private, max-age=86400"}
    return FileResponse(path, media_type="image/jpeg", headers=headers)


@router.get("/turns/{turn_id}/events", response_class=StreamingResponse)
async def follow(row: models.AgentTurn = Depends(_own_turn)) -> StreamingResponse:
    """The whole answer after every change, until it is finished."""
    turn = agent.running(row.id, row.user_id)
    finished = agent.out(row)

    async def events() -> AsyncIterator[str]:
        if turn is None:
            yield f"data: {schemas.AgentAnswer(**finished.model_dump()).model_dump_json()}\n\n"
            return
        async for answer in turn.news():
            yield f"data: {answer.model_dump_json()}\n\n" if answer else ": wait\n\n"

    headers = {"Cache-Control": "no-store", "X-Accel-Buffering": "no"}
    return StreamingResponse(events(), media_type="text/event-stream", headers=headers)


@router.post("/turns/{turn_id}:stop", status_code=204)
async def stop(row: models.AgentTurn = Depends(_own_turn)) -> None:
    if turn := agent.running(row.id, row.user_id):
        turn.stop()


@router.post("/turns/{turn_id}:decide", status_code=204)
async def decide(
    body: schemas.AgentDecision, row: models.AgentTurn = Depends(_own_turn)
) -> None:
    """Answers a question of the application."""
    turn = agent.running(row.id, row.user_id)
    if not turn or not turn.decide(body.question_id, body.agreed, body.choice):
        raise HTTPException(409, "This question is no longer open.")


@router.post(
    "/turns/{turn_id}:continue", response_model=schemas.AgentTurnOut, status_code=202
)
async def go_on(
    request: Request,
    row: models.AgentTurn = Depends(_own_turn),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AgentTurnOut:
    """Goes on with an answer that was interrupted. Photos that are done stay as they
    are, and the others are not searched again."""
    await _require_enabled(db, user)
    try:
        cookie = session_cookie(request)
        return agent.out(await agent.go_on(db, row, request.app, cookie))
    except agent.Busy as exc:
        raise HTTPException(409, str(exc)) from exc


@router.post("/turns/{turn_id}:undo", response_model=schemas.AgentTurnOut)
async def undo(
    request: Request,
    row: models.AgentTurn = Depends(_own_turn),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.AgentTurnOut:
    """Takes all changes of an answer back."""
    # Another device may have done it meanwhile.
    await db.refresh(row, ["answer", "undo"])
    if agent.running(row.id, row.user_id):
        raise HTTPException(409, "Please stop the current request first.")
    if not row.undo:
        raise HTTPException(409, "There is nothing to take back.")
    cookie = session_cookie(request)
    try:
        with agent.taking_back(row), agent.api_of(request.app, cookie) as client:
            shown = await agent.take_back(row, client)
            row.answer = shown.model_dump(mode="json")
            row.undo = []
            await db.commit()
    except agent.Busy as exc:
        raise HTTPException(409, str(exc)) from exc
    return agent.out(row)
