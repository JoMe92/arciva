"""Turning photos by quarters of a full turn, with everything that belongs to them."""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Sequence
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..storage import PosixStorage
from . import videos
from .derivatives import (
    DERIVATIVE_SIZES,
    create_missing_derivatives,
    find_preview,
    use_existing_derivatives,
)

logger = logging.getLogger("arciva.turning")

# Two turns of one photo at once would both start from the same orientation.
_lock = asyncio.Lock()


def _turn_point(point: Sequence[float]) -> list[float]:
    x, y = point
    return [1 - y, x]


def _turn_strokes(strokes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    def points(flat: list[float]) -> list[float]:
        pairs = zip(flat[::2], flat[1::2])
        return [value for pair in pairs for value in _turn_point(pair)]

    return [{**stroke, "points": points(stroke["points"])} for stroke in strokes]


def _turn_place(step: dict[str, Any]) -> dict[str, Any]:
    """A part of a mask or a repair, for a photo turned clockwise."""
    result = dict(step)
    for name in ("from", "to", "center"):
        if name in step:
            result[name] = _turn_point(step[name])
    if "strokes" in step:
        result["strokes"] = _turn_strokes(step["strokes"])
    if "offset" in step:
        x, y = step["offset"]
        result["offset"] = [-y, x]
    if step.get("type") == "radial":
        # An ellipse looks the same after half a turn.
        result["angle"] = ((step.get("angle") or 0.0) + 90) % 180
    if "rect" in step:
        x, y, width, height = step["rect"]
        result["rect"] = [min(max(1 - y - height, 0), 1), x, height, width]
    if "image" in step:
        result["quarters"] = ((step.get("quarters") or 0) + 1) % 4
    return result


def _turn_perspective(geometry: dict[str, Any]) -> dict[str, Any]:
    """The corners and guides that the geometry has, for a photo turned clockwise."""
    result: dict[str, Any] = {}
    if corners := geometry.get("corners"):
        # What was at the bottom left is at the top left now.
        turned = [_turn_point(corner) for corner in corners]
        result["corners"] = [turned[3], *turned[:3]]
    if guides := geometry.get("guides"):
        other = {"vertical": "horizontal", "horizontal": "vertical"}
        result["guides"] = {
            **guides,
            "mode": other.get(guides["mode"], guides["mode"]),
            "lines": [
                {**_turn_place(line), "direction": other[line["direction"]]}
                for line in guides.get("lines") or []
            ],
            "aspect": 0.0 - (guides.get("aspect") or 0.0),
        }
    return result


def _turn_once(quick_fix: dict[str, Any]) -> dict[str, Any]:
    """Adjustments that do to a photo turned clockwise what these did before."""
    result = dict(quick_fix)
    crop = quick_fix.get("crop")
    if crop:
        crop = result["crop"] = dict(crop)
        ratio = crop.get("aspect_ratio")
        if isinstance(ratio, (int, float)) and ratio > 0:
            crop["aspect_ratio"] = 1 / ratio
        elif isinstance(ratio, str) and ":" in ratio:
            crop["aspect_ratio"] = ":".join(reversed(ratio.split(":", 1)))
        rect = crop.get("rect")
        if rect:
            crop["rect"] = {
                "x": min(max(1 - rect["y"] - rect["height"], 0), 1),
                "y": rect["x"],
                "width": rect["height"],
                "height": rect["width"],
            }
    geometry = quick_fix.get("geometry")
    if geometry:
        result["geometry"] = {
            **geometry,
            # The left edge is on top now, and the top edge is on the right.
            "vertical": geometry.get("horizontal") or 0.0,
            "horizontal": -(geometry.get("vertical") or 0.0),
            "flipVertical": bool(geometry.get("flipHorizontal")),
            "flipHorizontal": bool(geometry.get("flipVertical")),
            **_turn_perspective(geometry),
        }
    if quick_fix.get("retouch"):
        result["retouch"] = [_turn_place(step) for step in quick_fix["retouch"]]
    if quick_fix.get("layers"):
        result["layers"] = [
            {**layer, "mask": [_turn_place(part) for part in layer.get("mask") or []]}
            for layer in quick_fix["layers"]
        ]
    return result


def turn_edits(edits: dict[str, Any] | None, quarters: int) -> dict[str, Any] | None:
    quick_fix = (edits or {}).get("quick_fix")
    if not quick_fix:
        return edits
    for _ in range(quarters % 4):
        quick_fix = _turn_once(quick_fix)
    return {**edits, "quick_fix": quick_fix}


async def turn_photos(
    db: AsyncSession, asset_ids: Sequence[UUID], quarters: int, *, user_id: UUID
) -> list[UUID]:
    """Turn photos clockwise and return those for which it was possible."""
    storage = PosixStorage.from_env()
    turned: list[UUID] = []
    async with _lock:
        for asset_id in asset_ids:
            asset = await db.scalar(
                select(models.Asset)
                .where(
                    models.Asset.id == asset_id,
                    models.Asset.user_id == user_id,
                    models.Asset.status == models.AssetStatus.READY,
                )
                .execution_options(populate_existing=True)
            )
            # The original of a video is shown, which stays as it is.
            if asset is None or videos.supports(asset.original_filename):
                continue
            # First, like everybody who changes these and the photo at the same time.
            await db.execute(
                select(models.MetadataState.id)
                .join(models.ProjectAsset)
                .where(models.ProjectAsset.asset_id == asset_id)
                .order_by(models.MetadataState.id)
                .with_for_update(of=models.MetadataState),
                execution_options={"include_deleted": True},
            )
            asset.turn = ((asset.turn or 0) + quarters) % 4
            if quarters % 2:
                asset.width, asset.height = asset.height, asset.width
            try:
                await create_missing_derivatives(
                    db, asset, storage, tuple(DERIVATIVE_SIZES)
                )
                if not find_preview(asset, storage):
                    raise FileNotFoundError("the photo has no file to turn")
                await use_existing_derivatives(db, asset, storage, quarters)
            except (OSError, ValueError) as exc:
                logger.warning("turn_photos: asset=%s failed: %s", asset_id, exc)
                await db.rollback()
                continue
            for table in (models.MetadataState, models.EditVersion):
                rows = await db.scalars(
                    select(table)
                    .join(models.ProjectAsset, models.ProjectAsset.id == table.link_id)
                    .where(models.ProjectAsset.asset_id == asset_id)
                    # Photos that were removed from a project can come back.
                    .execution_options(populate_existing=True, include_deleted=True)
                )
                for row in rows:
                    row.edits = turn_edits(row.edits, quarters)
            await db.commit()
            was_developed = asset.developed
            await db.refresh(asset, ["developed"])
            if asset.developed != was_developed:
                # Meanwhile, the photo got other files for its old orientation.
                await create_missing_derivatives(
                    db, asset, storage, tuple(DERIVATIVE_SIZES)
                )
                await db.commit()
            turned.append(asset_id)
    return turned
