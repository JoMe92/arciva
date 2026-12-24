"""Title, caption, keywords and copyright. The original files stay as they are."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from .photo_dates import with_pairs
from .photo_index import (
    index_photo,
    photo_copyright,
    photo_description,
    photo_keywords,
    photo_title,
)

_CHUNK = 500


def _shown(asset: models.Asset) -> dict[str, Any]:
    """The texts of a photo, wherever they come from."""
    file, texts = asset.metadata_json, asset.texts
    return {
        "title": photo_title(file, texts) or "",
        "caption": photo_description(file, texts) or "",
        "keywords": photo_keywords(file, asset.keywords, texts),
        "copyright": photo_copyright(file, texts) or "",
    }


def _changed(asset: models.Asset, change: schemas.PhotoTextsChange) -> dict[str, Any]:
    shown = _shown(asset)
    wanted = change.model_dump(include=set(shown), exclude_none=True)
    if change.add_keywords or change.remove_keywords:
        removed = {word.casefold() for word in change.remove_keywords or ()}
        words = {
            word.casefold(): word
            for word in wanted.get("keywords", shown["keywords"])
            if word.casefold() not in removed
        }
        for word in change.add_keywords or ():
            words.setdefault(word.casefold(), word)
        wanted["keywords"] = [
            # Those of a file can be longer than what may be entered.
            word[: schemas.MAX_KEYWORD]
            for word in list(words.values())[: schemas.MAX_KEYWORDS]
        ]
    # What is right already stays connected with the file.
    different = {name: text for name, text in wanted.items() if text != shown[name]}
    return {**(asset.texts or {}), **different}


async def change_texts(
    db: AsyncSession, change: schemas.PhotoTextsChange, *, user_id: UUID
) -> list[schemas.PhotoTextsChanged]:
    """Returns the photos that have other texts now."""
    restored = {
        photo.asset_id: photo.texts.model_dump(exclude_none=True)
        for photo in change.photos or ()
    }
    asset_ids: Sequence[UUID] = list(
        restored or await with_pairs(db, set(change.asset_ids or ()), user_id)
    )
    changed: list[schemas.PhotoTextsChanged] = []
    for start in range(0, len(asset_ids), _CHUNK):
        assets = await db.scalars(
            select(models.Asset).where(
                models.Asset.id.in_(asset_ids[start : start + _CHUNK]),
                models.Asset.user_id == user_id,
            )
        )
        for asset in assets:
            before = asset.texts or {}
            after = restored[asset.id] if restored else _changed(asset, change)
            if after == before:
                continue
            asset.texts = after or None
            index_photo(asset)
            changed.append(
                schemas.PhotoTextsChanged(
                    asset_id=asset.id,
                    texts=schemas.PhotoTexts(**after),
                    previous=schemas.PhotoTexts(**before),
                )
            )
    if changed:
        await db.commit()
    return changed
