"""The chats of an account with the assistant: what they are called and where they are.

A chat begins with its first request, and stays until the user deletes it. It may belong
to a project, which only says where the list shows it. What a request is about is decided
by the page that is open, see ``agent``.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas

#: Letters of a title that comes from a request.
TITLE_LENGTH = 60


class Gone(LookupError):
    """Says to the user what does not exist, for them."""


def title_of(request: str) -> str:
    """The beginning of the first request. Asking a model for it would cost the plan."""
    words = " ".join(request.split())
    if len(words) <= TITLE_LENGTH:
        return words or "Chat"
    # Whole words, unless the first one is longer than a title.
    short = words[: TITLE_LENGTH - 1].rsplit(" ", 1)[0] or words[: TITLE_LENGTH - 1]
    return f"{short.rstrip('.,;:!?')}…"


async def find(db: AsyncSession, user_id: UUID, chat_id: UUID) -> models.AgentChat:
    row = await db.get(models.AgentChat, chat_id)
    if row is None or row.user_id != user_id:
        raise Gone("There is no such chat.")
    return row


async def _own_project(
    db: AsyncSession, user_id: UUID, project_id: UUID | None
) -> UUID | None:
    """The page says which project is open. It counts only if it is one of the user."""
    if project_id is None:
        return None
    project = models.Project
    return await db.scalar(
        select(project.id).where(project.id == project_id, project.user_id == user_id)
    )


async def latest(db: AsyncSession, user_id: UUID) -> models.AgentChat | None:
    """The chat that was used last, for requests that name none."""
    chat = models.AgentChat
    return await db.scalar(
        select(chat)
        .where(chat.user_id == user_id, chat.archived_at.is_(None))
        .order_by(chat.updated_at.desc())
        .limit(1)
    )


async def begin(
    db: AsyncSession,
    user_id: UUID,
    chat_id: UUID | None,
    request: str,
    project_id: UUID | None,
) -> models.AgentChat:
    """A chat that begins in an open project belongs to it."""
    row = models.AgentChat(
        user_id=user_id,
        title=title_of(request),
        project_id=await _own_project(db, user_id, project_id),
    )
    if chat_id:
        row.id = chat_id
    db.add(row)
    await db.flush()
    return row


def touch(row: models.AgentChat) -> None:
    row.updated_at = datetime.now(timezone.utc)


async def list_all(db: AsyncSession, user_id: UUID) -> list[schemas.AgentChatOut]:
    """All chats of the account, the one that was used last first."""
    chat, project = models.AgentChat, models.Project
    rows = await db.execute(
        select(chat, project.title)
        .outerjoin(project, project.id == chat.project_id)
        .where(chat.user_id == user_id)
        .order_by(chat.updated_at.desc())
    )
    return [out(row, title) for row, title in rows]


def out(row: models.AgentChat, project_title: str | None) -> schemas.AgentChatOut:
    return schemas.AgentChatOut(
        id=row.id,
        title=row.title,
        project_id=row.project_id,
        project_title=project_title if row.project_id else None,
        archived=row.archived_at is not None,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


async def shown(db: AsyncSession, row: models.AgentChat) -> schemas.AgentChatOut:
    title = None
    if row.project_id:
        project = models.Project
        title = await db.scalar(
            select(project.title).where(project.id == row.project_id)
        )
    return out(row, title)


async def change(
    db: AsyncSession, row: models.AgentChat, wanted: schemas.AgentChatChange
) -> None:
    given: dict[str, Any] = wanted.model_dump(exclude_unset=True)
    if given.get("title"):
        row.title = given["title"]
    if "project_id" in given:
        project_id = await _own_project(db, row.user_id, given["project_id"])
        if given["project_id"] and not project_id:
            raise Gone("Project not found")
        row.project_id = project_id
    if given.get("archived") is not None:
        # The time it had stays, so that an archive does not change its order.
        if given["archived"] and row.archived_at is None:
            row.archived_at = datetime.now(timezone.utc)
        elif not given["archived"]:
            row.archived_at = None
    await db.commit()


async def remove(db: AsyncSession, row: models.AgentChat) -> list[UUID]:
    """Deletes the chat with its requests. Returns the example pictures that were
    attached to them, for chats of earlier versions, which had no folder of their own.
    """
    turn = models.AgentTurn
    answers = await db.scalars(select(turn.answer).where(turn.chat_id == row.id))
    pictures = [
        UUID(picture)
        for answer in answers
        for picture in (answer or {}).get("pictures", [])
    ]
    # By name: tables of earlier versions do not pass the deletion on.
    await db.execute(delete(turn).where(turn.chat_id == row.id))
    await db.delete(row)
    await db.commit()
    return pictures
