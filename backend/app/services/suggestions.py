"""Adjustments that suit a photo, found by looking at its preview."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Sequence
from uuid import UUID

import arciva_imaging

from .. import models
from ..storage import PosixStorage
from . import derivatives

logger = logging.getLogger(__name__)

#: One processor core each. The others keep the app responsive.
_analysing = asyncio.Semaphore(3)


async def suggest(
    assets: Sequence[models.Asset], storage: PosixStorage
) -> dict[UUID, dict[str, Any]]:
    """Leaves out photos that cannot be read."""

    async def analyse(asset: models.Asset) -> dict[str, Any] | None:
        # In the orientation that is shown, so the crop fits.
        file = derivatives.find_file(
            asset, derivatives.GRID_VARIANT, storage
        ) or derivatives.find_preview(asset, storage)
        if not file:
            return None
        async with _analysing:
            try:
                answer = await asyncio.to_thread(
                    arciva_imaging.suggest_adjustments, str(file[1])
                )
            except (ValueError, OSError):
                logger.warning("no suggestions for asset %s", asset.id, exc_info=True)
                return None
        return json.loads(answer)

    found = await asyncio.gather(*map(analyse, assets))
    return {asset.id: item for asset, item in zip(assets, found) if item is not None}
