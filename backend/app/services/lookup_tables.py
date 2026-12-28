"""Lookup tables: files that give each color another one.

Users bring them as .cube, .3dl or HaldCLUT files, or make them from edits and films. All
are kept in the same form: 32 bit floats for encoded sRGB, red changing fastest. A file is
named after its content, so edits refer to it by name and it never changes.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

import arciva_imaging
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..files import unfinished_file
from ..storage import PosixStorage
from . import film_grain

logger = logging.getLogger("arciva.lookup_tables")

#: Text files with 65 colors per side have about 8 MB.
MAX_FILE_BYTES = 32 * 1024 * 1024
#: Colors per side of new tables. More would not look different.
SIDE = 33
#: Edits that are not saved yet need their table too.
KEEP_UNUSED_SECONDS = 7 * 24 * 60 * 60


def store(storage: PosixStorage, table: bytes) -> str:
    """Keeps what the native module returned. Returns the name of the content."""
    content = hashlib.sha256(table).hexdigest()
    path = storage.lookup_table(content)
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        os.utime(path)
        return content
    with unfinished_file(path.parent) as file:
        file.write(table)
    os.replace(file.name, path)
    return content


async def add(
    db: AsyncSession, user_id: UUID, name: str, content: str, source: str
) -> models.LookupTable:
    """The table in the list of the user. The same content is not listed twice."""
    known = select(models.LookupTable).where(
        models.LookupTable.user_id == user_id,
        models.LookupTable.content == content,
    )
    table = await db.scalar(known)
    if table is None:
        try:
            async with db.begin_nested():
                table = models.LookupTable(
                    user_id=user_id, content=content, name=name, source=source
                )
                db.add(table)
        except IntegrityError:
            # The same file arrived twice at the same time.
            table = (await db.scalars(known)).one()
    table.name, table.source, table.removed_at = name, source, None
    await db.commit()
    await db.refresh(table)
    return table


async def remove(db: AsyncSession, table: models.LookupTable) -> None:
    """Photos that have it stay as they are."""
    table.removed_at = datetime.now(timezone.utc)
    await db.commit()


def for_renderer(
    storage: PosixStorage,
    adjustments: schemas.QuickFixAdjustments,
    tables: Path | None = None,
) -> str:
    """The edits as JSON, as the native module expects them after the development.

    `tables` is the folder with the lookup tables if they are not in the storage.
    """
    values = adjustments.model_dump(
        mode="json", exclude=set(schemas.Development.model_fields), exclude_none=True
    )
    in_look = values.get("look", {}).get("adjustments", {})
    for lut in (values.get("lut"), in_look.get("lut")):
        if lut:
            # Not from the client: `LookupTableSettings` has no such field.
            path = storage.lookup_table(lut["externalId"])
            lut["file"] = str(tables / path.name if tables else path)
    if film_grain.is_black_white(adjustments):
        film_grain.take_colors(values)
    return json.dumps(values)


def cube(storage: PosixStorage, content: str, title: str) -> str:
    """The .cube file. Raises OSError if the table is gone."""
    table = storage.lookup_table(content).read_bytes()
    return arciva_imaging.cube_file(table, title)


async def _in_edits(db: AsyncSession) -> set[str]:
    """The tables that any edits use."""
    used: set[str] = set()
    in_look = ("lut", "externalId")
    in_step = ("look", "adjustments", *in_look)
    for column, path in (
        (models.MetadataState.edits, ("quick_fix", *in_look)),
        (models.MetadataState.edits, ("quick_fix", *in_step)),
        (models.EditVersion.edits, ("quick_fix", *in_look)),
        (models.EditVersion.edits, ("quick_fix", *in_step)),
        (models.Look.adjustments, in_look),
    ):
        content = column[path].as_string()
        used.update(
            await db.scalars(
                select(content).where(content.is_not(None)).distinct(),
                # Photos can come back from the trash.
                execution_options={"include_deleted": True},
            )
        )
    return used


async def delete_unused(db: AsyncSession, storage: PosixStorage) -> int:
    """Deletes tables that were removed and that no edits need any more."""
    folder = storage.lookup_table("x").parent
    before = time.time() - KEEP_UNUSED_SECONDS
    old = [path for path in folder.glob("*") if path.stat().st_mtime < before]
    if not old:
        return 0
    offered = set(
        await db.scalars(
            select(models.LookupTable.content).where(
                models.LookupTable.removed_at.is_(None)
            )
        )
    )
    old = [path for path in old if path.stem not in offered]
    used = await _in_edits(db) if old else set()
    deleted = 0
    for path in old:
        if path.stem in used:
            continue
        await db.execute(
            delete(models.LookupTable).where(models.LookupTable.content == path.stem)
        )
        await db.commit()
        path.unlink(missing_ok=True)
        deleted += 1
    return deleted
