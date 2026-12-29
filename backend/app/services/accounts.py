"""Accounts from the view of the owner of the server: list, lock and delete them."""

from __future__ import annotations

import asyncio
import logging
import shutil
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..deps import get_settings
from ..storage import PosixStorage
from . import agent_pictures, codex_login, galleries, jobs, original_places, sounds
from .moving.catalogs import catalog_path
from .trash import BATCH, INCLUDE_DELETED, delete_for_good

logger = logging.getLogger("arciva.accounts")

#: Settings are stored under a name that ends with the account.
_SETTINGS_OF_ACCOUNTS = (
    "stack_pairs",
    "ai_program",
    "photo_analysis",
    "photo_analysis_phone",
    "photo_search",
    "photo_search_problem",
    "image_hub",
)


async def list_accounts(db: AsyncSession) -> list[schemas.AccountOut]:
    last_seen = (
        select(func.max(models.UserSession.last_seen_at))
        .where(models.UserSession.user_id == models.User.id)
        .scalar_subquery()
    )
    used = (
        select(func.coalesce(func.sum(models.Asset.size_bytes), 0))
        .where(models.Asset.user_id == models.User.id)
        .scalar_subquery()
    )
    rows = await db.execute(
        select(models.User, last_seen, used)
        .where(models.User.deleted_at.is_(None))
        .order_by(models.User.created_at),
        execution_options=INCLUDE_DELETED,
    )
    return [
        schemas.AccountOut(
            id=user.id,
            email=user.email,
            is_owner=bool(user.is_owner),
            locked=user.locked_at is not None,
            second_factor=user.totp_enabled_at is not None,
            created_at=user.created_at,
            last_seen_at=seen,
            used_bytes=int(size),
        )
        for user, seen, size in rows
    ]


async def log_out(
    db: AsyncSession, user_id: UUID, except_session: UUID | None = None
) -> None:
    query = delete(models.UserSession).where(models.UserSession.user_id == user_id)
    if except_session:
        query = query.where(models.UserSession.id != except_session)
    await db.execute(query)


async def mark_deleted(db: AsyncSession, user: models.User) -> None:
    """Nobody can log in from now on. The photos follow, which can take minutes."""
    now = datetime.now(timezone.utc)
    await db.execute(
        update(models.User)
        .where(models.User.id == user.id)
        .values(
            deleted_at=now,
            locked_at=now,
            # The address can have a new account at once.
            email=f"{user.id}@deleted.invalid",
            totp_secret=None,
            recovery_codes=None,
        )
        .execution_options(synchronize_session=False)
    )
    await codex_login.cancel(user.id)
    await log_out(db, user.id)
    # The links of its galleries end with it.
    for gallery_id in (
        await db.scalars(
            select(models.Gallery.id).where(models.Gallery.user_id == user.id)
        )
    ).all():
        await db.execute(delete(models.Gallery).where(models.Gallery.id == gallery_id))
        galleries.remove_files(PosixStorage.from_env(), gallery_id)


async def delete_marked(db: AsyncSession, storage: PosixStorage) -> int:
    """Delete everything of accounts that are gone. Can be interrupted and repeated.

    Raises OriginalsUnavailable while the drive with the photos is gone.
    """
    marked = (
        await db.scalars(
            select(models.User.id).where(models.User.deleted_at.is_not(None))
        )
    ).all()
    for user_id in marked:
        await _delete_data(db, storage, user_id)
        logger.info("deleted account=%s", user_id)
    return len(marked)


async def _delete_data(db: AsyncSession, storage: PosixStorage, user_id: UUID) -> None:
    while True:
        assets = (
            await db.scalars(
                select(models.Asset)
                .where(models.Asset.user_id == user_id)
                .limit(BATCH),
                execution_options=INCLUDE_DELETED,
            )
        ).all()
        if not assets:
            break
        await delete_for_good(db, assets, storage)
    # Its name comes from the address of the account.
    if folder_name := await db.scalar(
        select(models.User.originals_folder).where(models.User.id == user_id)
    ):
        await asyncio.to_thread(
            original_places.remove_empty_folders, storage, folder_name
        )
    settings = get_settings()
    for job in (models.ExportJob, models.BulkImageExport):
        for job_id in await db.scalars(select(job.id).where(job.user_id == user_id)):
            folder = Path(settings.fs_exports_dir) / job_id.hex
            shutil.rmtree(folder, ignore_errors=True)
    for move_id in await db.scalars(
        select(models.Move.id).where(models.Move.user_id == user_id)
    ):
        catalog_path(storage, move_id).unlink(missing_ok=True)
    shutil.rmtree(sounds.folder_of(storage, user_id), ignore_errors=True)
    agent_pictures.forget(user_id)
    for program in ("claude", "codex"):
        folder = Path(settings.ai_config_root) / program / str(user_id)
        shutil.rmtree(folder, ignore_errors=True)
    names = [f"{name}:{user_id}" for name in _SETTINGS_OF_ACCOUNTS]
    await db.execute(delete(models.AppSetting).where(models.AppSetting.key.in_(names)))
    # Everything else refers to the account and goes with it.
    await db.execute(delete(models.User).where(models.User.id == user_id))
    await db.commit()


async def start_deleting() -> None:
    try:
        await jobs.enqueue("delete_accounts")
    except Exception:
        # The daily job does it as well.
        logger.exception("could not start to delete an account")


async def find_owner(db: AsyncSession) -> models.User | None:
    """Whoever set up this server, for what no logged in user has done."""
    return await db.scalar(
        select(models.User).where(models.User.is_owner.is_(True)).limit(1)
    )
