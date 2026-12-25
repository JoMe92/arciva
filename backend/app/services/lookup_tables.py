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
from tempfile import NamedTemporaryFile
from uuid import UUID

import arciva_imaging
from sqlalchemy import String, cast, delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..storage import PosixStorage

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
    with NamedTemporaryFile(dir=path.parent, suffix=".part", delete=False) as file:
        file.write(table)
    os.chmod(file.name, 0o640)
    os.replace(file.name, path)
    return content


async def add(
    db: AsyncSession, user_id: UUID, name: str, content: str, source: str
) -> models.LookupTable:
    """The table in the list of the user. The same content is not listed twice."""
    table = await db.scalar(
        select(models.LookupTable).where(
            models.LookupTable.user_id == user_id,
            models.LookupTable.content == content,
        )
    )
    if table is None:
        table = models.LookupTable(user_id=user_id, content=content)
        db.add(table)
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
    table: Path | None = None,
) -> str:
    """The edits as JSON, as the native module expects them after the development.

    `table` is the file of the lookup table if it is not in the storage.
    """
    values = adjustments.model_dump(
        mode="json", exclude=set(schemas.Development.model_fields), exclude_none=True
    )
    if adjustments.lut:
        # Not from the client: `LookupTableSettings` has no such field.
        path = table or storage.lookup_table(adjustments.lut.externalId)
        values["lut"]["file"] = str(path)
    return json.dumps(values)


def cube(storage: PosixStorage, content: str, title: str) -> str:
    """The .cube file. Raises OSError if the table is gone."""
    table = storage.lookup_table(content).read_bytes()
    return arciva_imaging.cube_file(table, title)


async def _in_edits(db: AsyncSession) -> str:
    """All edits with a table, as one text. There are few of them."""
    texts = []
    for column in (
        models.MetadataState.edits,
        models.EditVersion.edits,
        models.Look.adjustments,
    ):
        text = cast(column, String)
        found = await db.scalars(
            select(text).where(text.contains("externalId")),
            # Photos can come back from the trash.
            execution_options={"include_deleted": True},
        )
        texts += found
    return "\n".join(texts)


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
    edits = await _in_edits(db) if old else ""
    deleted = 0
    for path in old:
        if path.stem in edits:
            continue
        await db.execute(
            delete(models.LookupTable).where(models.LookupTable.content == path.stem)
        )
        await db.commit()
        path.unlink(missing_ok=True)
        deleted += 1
    return deleted
