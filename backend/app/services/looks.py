"""Saved looks, and what a photo with a look over its own edits becomes as one of them.

A look is one step, so the look that a photo has already must become part of the new
one. The renderer first takes the photo's own values and then those of the look. In a
single step it has one order for all of them: light and color, clarity, a table,
sharpness. So the own values stay as they are, and the colors of the look below become
a lookup table that comes after them. Only its clarity, which cannot be part of a
table, moves before it.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

import arciva_imaging
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..storage import PosixStorage
from . import lookup_tables
from .storage_space import room_for

Values = dict[str, Any]

#: What a table can hold, with the first and the last step of the renderer that uses it.
COLORS = {
    "exposure": (0, 0),
    # Temperature and tint at once, saturation after the curves.
    "color": (1, 5),
    "levels": (2, 2),
    "curves": (3, 4),
    "hsl": (6, 6),
    "pointColors": (7, 7),
    "blackWhite": (8, 8),
    "colorGrading": (9, 9),
    "splitToning": (10, 10),
}
#: These need the surroundings of a pixel.
DETAILS = {"dehaze": 11, "clarity": 12, "texture": 13, "sharpen": 15}
_STEPS = {**COLORS, **{name: (step, step) for name, step in DETAILS.items()}}
_LUT = {"lut": (14, 14)}
#: 52 colors per side with three numbers of four bytes. See `edits_table` in native/.
TABLE_BYTES = 52**3 * 12
STEP_VALUES = frozenset(schemas.LookStepAdjustments.model_fields)


def _idle(name: str, value: BaseModel) -> bool:
    if name == "blackWhite":
        # Takes the colors away also without any other value.
        return not value.enabled
    return name != "lut" and value == type(value)()


def full(values: Values) -> Values:
    """The values that change something, with all that are missing."""
    known = {k: v for k, v in values.items() if k in STEP_VALUES and v}
    step = schemas.LookStepAdjustments.model_validate(known)
    found = {}
    for name in known:
        value = getattr(step, name)
        if isinstance(value, BaseModel):
            value = None if _idle(name, value) else value.model_dump(exclude={"seed"})
        if value:
            found[name] = value
    return found


def _changing(values: Values) -> Values:
    used = full(values)
    return {k: v for k, v in values.items() if k in used or k not in STEP_VALUES}


def _in_order(own: Values, look: Values) -> bool:
    """Whether a single step calculates all of `own` before all of `look` anyway."""
    if "lut" in own and "lut" in look:
        return False
    # The table of the photo comes after its look.
    last = max((_STEPS[name][1] for name in own if name in _STEPS), default=-1)
    steps = _STEPS | _LUT
    return all(steps[name][0] > last for name in look if name in steps)


def _table(storage: PosixStorage, own: Values, look: Values, strength: float) -> bytes:
    """What the look, and then the table of the photo, do to each color."""
    colors = {k: v for k, v in look.items() if k in COLORS or k == "lut"}
    edits = schemas.QuickFixAdjustments.model_validate(
        {
            "look": {"strength": strength, "adjustments": colors},
            "lut": own.get("lut"),
        }
    )
    return arciva_imaging.edits_table(lookup_tables.for_renderer(storage, edits))


def combined(
    storage: PosixStorage, own: Values, over: Values, name: str
) -> tuple[Values, bool]:
    """The own values of a photo and the look over them, as a single look.

    Also tells whether it has a new table. Raises ValueError or OSError if a table that
    is needed cannot be read.
    """
    look = _changing(over["adjustments"])
    strength = over["strength"]
    if strength == 0:
        look = {}
    used = _changing(own)
    if not look or (strength == 1 and _in_order(used, look)):
        return {**look, **used}, False

    together = dict(used)
    has_table = any(key in COLORS or key == "lut" for key in look)
    if has_table:
        table = _table(storage, used, look, strength)
        content = lookup_tables.store(storage, table)
        together["lut"] = {"externalId": content, "intensity": 1.0, "name": name}
    for key in DETAILS:
        if key in look:
            mine = used.get(key) or {}
            amount = mine.get("amount", 0) + strength * look[key]["amount"]
            together[key] = {
                **look[key],
                **mine,
                "amount": round(max(-1.0, min(amount, 1.0)), 4),
            }
    for key in ("grain", "vignette"):
        # Those of the photo take the place of those of the look.
        if key in look and key not in used:
            amount = round(strength * look[key]["amount"], 4)
            together[key] = {**look[key], "amount": amount}
    return together, has_table


async def values_to_save(
    db: AsyncSession,
    user_id: UUID,
    name: str,
    given: schemas.LookIn | schemas.LookPatch,
) -> tuple[Values, Values | None]:
    """The adjustments of a look, and those of them that are the photo's own."""

    def values_of(part: BaseModel | None) -> Values | None:
        return part and part.model_dump(mode="json", exclude_none=True)

    own = values_of(given.adjustments) or {}
    look = values_of(given.over)
    if look is None:
        return own, values_of(given.own)
    (await room_for(db, user_id)).check(TABLE_BYTES)
    storage = PosixStorage.from_env()
    values, is_new = await asyncio.to_thread(combined, storage, own, look, name)
    if is_new:
        await _allow(db, user_id, values["lut"]["externalId"], name)
    # The pattern of the grain belongs to the photo.
    checked = schemas.LookAdjustments.model_validate(values)
    return checked.model_dump(mode="json", exclude_none=True), own


async def _allow(db: AsyncSession, user_id: UUID, content: str, name: str) -> None:
    """Lets the user load a table, without a place in the list of tables. It is deleted
    when no look and no photo needs it any more."""
    known = select(models.LookupTable.id).where(
        models.LookupTable.user_id == user_id, models.LookupTable.content == content
    )
    if await db.scalar(known) is None:
        db.add(
            models.LookupTable(
                user_id=user_id,
                content=content,
                name=name,
                source="edits",
                removed_at=datetime.now(timezone.utc),
            )
        )
        await db.flush()
