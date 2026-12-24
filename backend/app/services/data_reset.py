from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

TABLE_DELETE_ORDER = [
    "bulk_image_exports",
    "creations",
    "export_jobs",
    "galleries",
    "thing_refusals",
    "thing_vectors",
    "photo_things",
    "subjects",
    "photo_scans",
    "derivatives",
    "asset_folders",
    "uploads",
    "known_files",
    "arriving_records",
    "move_photos",
    "moves",
    "asset_metadata_states",
    "project_asset_pairs",
    "project_assets",
    "assets",
    "projects",
    "looks",
]


async def wipe_application_data(db: AsyncSession) -> None:
    for table in TABLE_DELETE_ORDER:
        await db.execute(text(f"DELETE FROM {table}"))
