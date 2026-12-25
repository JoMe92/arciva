"""Saving the edits of photos, of one or of many at once."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..storage import PosixStorage
from . import edit_images
from .metadata_states import new_state

#: Stay if they are not mentioned: a page from before an update does not know them and
#: must not delete them.
KEPT = (
    "film",
    "layers",
    "retouch",
    "lut",
    "ownProfile",
    "calibration",
    "neutral",
)


def merged_edits(
    saved: dict[str, Any] | None, adjustments: schemas.QuickFixAdjustments
) -> dict[str, Any] | None:
    """The edits of a photo with these adjustments in place of the earlier ones."""
    edits = dict(saved or {})
    payload = adjustments.model_dump(mode="json", exclude_none=True)
    for name in KEPT:
        if name not in adjustments.model_fields_set:
            payload[name] = (edits.get("quick_fix") or {}).get(name)
        if not payload.get(name):
            payload.pop(name, None)
    if payload:
        edits["quick_fix"] = payload
    else:
        edits.pop("quick_fix", None)
    return edits or None


def _changed_since(state: models.MetadataState, age_seconds: float) -> bool:
    changed = state.updated_at
    if changed is None:
        return False
    if changed.tzinfo is None:
        changed = changed.replace(tzinfo=timezone.utc)
    return changed > datetime.now(timezone.utc) - timedelta(seconds=age_seconds)


async def save_many(
    db: AsyncSession,
    project_id: UUID,
    user_id: UUID,
    items: list[schemas.QuickFixItem],
) -> tuple[list[UUID], list[schemas.QuickFixRefused]]:
    """Saves what can be saved, so that one photo does not hold up the others."""
    wanted = {item.asset_id for item in items}
    rows = await db.execute(
        select(models.ProjectAsset, models.MetadataState)
        .outerjoin(
            models.MetadataState,
            models.MetadataState.link_id == models.ProjectAsset.id,
        )
        .where(
            models.ProjectAsset.project_id == project_id,
            models.ProjectAsset.user_id == user_id,
            models.ProjectAsset.asset_id.in_(wanted),
        )
    )
    links = {link.asset_id: (link, state) for link, state in rows}
    storage = PosixStorage.from_env()
    saved: list[UUID] = []
    refused: list[schemas.QuickFixRefused] = []
    for item in items:
        link, state = links.get(item.asset_id, (None, None))
        edits = merged_edits(state.edits if state else None, item.adjustments)
        reason = None
        if link is None:
            reason = "The photo is no longer in this project."
        elif edit_images.missing(storage, item.asset_id, item.adjustments):
            reason = "A file of these edits is missing."
        elif (
            item.age_seconds is not None
            and state is not None
            # They may have arrived although the device did not hear of it.
            and edits != state.edits
            and _changed_since(state, item.age_seconds)
        ):
            reason = "The photo was changed on another device meanwhile."
        if reason or link is None:
            refused.append(
                schemas.QuickFixRefused(asset_id=item.asset_id, reason=reason or "")
            )
            continue
        if state is None:
            state = new_state(link)
            db.add(state)
        state.edits = edits
        saved.append(item.asset_id)
    await db.commit()
    return saved, refused
