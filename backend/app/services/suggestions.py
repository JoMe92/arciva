"""Adjustments that suit a photo, found by looking at its preview."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Callable, Mapping, Sequence
from uuid import UUID

import arciva_imaging

from .. import models
from ..storage import PosixStorage
from . import derivatives

logger = logging.getLogger(__name__)

#: One processor core each. The others keep the app responsive.
_analysing = asyncio.Semaphore(3)


async def _look_at(
    assets: Sequence[models.Asset],
    storage: PosixStorage,
    analyse: Callable[[models.Asset, str], str],
) -> dict[UUID, dict[str, Any]]:
    """What `analyse` finds in the preview. Leaves out photos that cannot be read."""

    async def look(asset: models.Asset) -> dict[str, Any] | None:
        # In the orientation that is shown, so the crop fits.
        file = derivatives.find_file(
            asset, derivatives.GRID_VARIANT, storage
        ) or derivatives.find_preview(asset, storage)
        if not file:
            return None
        async with _analysing:
            try:
                answer = await asyncio.to_thread(analyse, asset, str(file[1]))
            except (ValueError, OSError):
                logger.warning("no suggestions for asset %s", asset.id, exc_info=True)
                return None
        return json.loads(answer)

    found = await asyncio.gather(*map(look, assets))
    return {asset.id: item for asset, item in zip(assets, found) if item is not None}


async def suggest(
    assets: Sequence[models.Asset],
    storage: PosixStorage,
    films: Mapping[UUID, dict[str, Any]] | None = None,
) -> dict[UUID, dict[str, Any]]:
    """`films` has the settings of scans that are developed first."""

    def analyse(asset: models.Asset, path: str) -> str:
        film = (films or {}).get(asset.id)
        edits = json.dumps({"film": film}) if film else None
        return arciva_imaging.suggest_adjustments(path, edits)

    return await _look_at(assets, storage, analyse)


async def analyse_film(
    assets: Sequence[models.Asset], storage: PosixStorage, kind: str | None = None
) -> dict[UUID, dict[str, Any]]:
    """Values that develop scans of film, see `schemas.FilmAnalysis`."""

    def analyse(_: models.Asset, path: str) -> str:
        return arciva_imaging.analyze_film(path, kind)

    return await _look_at(assets, storage, analyse)
