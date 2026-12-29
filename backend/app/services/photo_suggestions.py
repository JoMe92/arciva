"""Ratings and picks the AI suggests. They only count once the user takes them over."""

from __future__ import annotations

import asyncio
import math
from collections import OrderedDict
from collections.abc import Sequence
from datetime import datetime, timezone
from typing import Any, NamedTuple
from uuid import UUID
from weakref import WeakValueDictionary

from sqlalchemy import ColumnElement, Select, and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from .. import models, schemas
from ..db import belongs_to
from .metadata_states import ensure_states_for_links

#: What the score is made of.
WEIGHTS = {"technique": 0.30, "composition": 0.35, "subject": 0.35}
_STARS_FROM = ((85, 5), (70, 4), (50, 3), (30, 2))
#: A pick belongs into a portfolio, and among the best photos of the whole library.
PICK_FROM = 85
PICK_SHARE = 0.01
#: So that a small library can have picks as well.
MIN_PICKS = 3


class Suggestion(NamedTuple):
    rating: int
    pick: bool
    score: int


def stars(score: int) -> int:
    return next((stars for limit, stars in _STARS_FROM if score >= limit), 1)


def opinion_of(analysis: models.PhotoAnalysis) -> schemas.AiOpinion | None:
    """Why a photo has its score, as far as it is known."""
    if analysis.score is None:
        return None
    details = analysis.details or {}
    reasons = details.get("reasons") or {}
    weights = details.get("weights") or WEIGHTS
    return schemas.AiOpinion(
        score=analysis.score,
        rating=stars(analysis.score),
        intent=details.get("intent") or None,
        parts=[
            schemas.AiOpinionPart(
                name=name,
                score=details[name],
                weight=weights[name],
                reason=reasons.get(name),
            )
            for name in WEIGHTS
            if name in details
        ],
        improve=details.get("improve") or [],
        judge=details.get("judge"),
        judged_at=analysis.finished_at,
    )


def rating_basis(by: str, rating: int, reason: str | None = None) -> dict[str, Any]:
    """For ``MetadataState.rating_basis``."""
    at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    return {"by": by, "rating": rating, "reason": reason, "at": at}


def stars_of(score: ColumnElement[int]) -> ColumnElement[int | None]:
    """The same in the database, and nothing for a photo without a score."""
    return case(
        (score.is_(None), None),
        *((score >= limit, stars) for limit, stars in _STARS_FROM),
        else_=1,
    )


_Version = tuple[UUID | None, UUID | None]
_limits: OrderedDict[UUID, tuple[_Version, int]] = OrderedDict()
_computing: WeakValueDictionary[UUID, asyncio.Lock] = WeakValueDictionary()
_MAX_ACCOUNTS = 128


async def _version(db: AsyncSession, user_id: UUID) -> _Version:
    # The first revision covers imports, status and trash. Scoring a photo must
    # not discard the library's positions, so it has its own revision.
    order, scores = models.LibraryRevision, models.ScoreRevision
    row = await db.execute(
        select(
            select(order.revision).where(order.user_id == user_id).scalar_subquery(),
            select(scores.revision).where(scores.user_id == user_id).scalar_subquery(),
        )
    )
    position, score = row.one()
    return position, score


async def pick_limit(db: AsyncSession, user_id: UUID) -> int:
    """Share one calculation across requests for an unchanged library."""
    # Get a connection before taking the lock. Other requests can already
    # hold all connections and be waiting for this same calculation.
    version = await _version(db, user_id)
    lock = _computing.setdefault(user_id, asyncio.Lock())
    waiting = lock.locked()
    async with lock:
        if waiting:
            version = await _version(db, user_id)
        known = _limits.get(user_id)
        if known and known[0] == version:
            _limits.move_to_end(user_id)
            return known[1]
        # If another process commits during the calculation, try once more.
        # A continuous import must not stall the request or fill the cache
        # with an answer computed across different revisions.
        for _ in range(2):
            limit = await _calculate_limit(db, user_id)
            current = await _version(db, user_id)
            if current == version:
                if version != (None, None):
                    _limits[user_id] = version, limit
                    _limits.move_to_end(user_id)
                    if len(_limits) > _MAX_ACCOUNTS:
                        _limits.popitem(last=False)
                break
            version = current
        return limit


async def _calculate_limit(db: AsyncSession, user_id: UUID) -> int:
    """The score from which photos are picks. More good photos raise it."""
    analysis, asset = models.PhotoAnalysis, models.Asset
    rows = await db.execute(
        select(analysis.score, func.count())
        .join(asset, asset.id == analysis.asset_id)
        .where(
            analysis.user_id == user_id,
            analysis.score >= PICK_FROM,
            asset.status == models.AssetStatus.READY,
        )
        .group_by(analysis.score)
        .order_by(analysis.score.desc())
    )
    counts = [tuple(row) for row in rows]
    if not counts:
        return 101
    allowed = max(MIN_PICKS, math.ceil(await _count_scored(db, user_id) * PICK_SHARE))
    limit, better = 101, 0
    for score, count in counts:
        better += count
        # The very best stay picks, even if more of them are equal than allowed.
        if better > allowed and limit <= 100:
            break
        limit = score
    return limit


async def _count_scored(db: AsyncSession, user_id: UUID) -> int:
    """Photos of the library with a score.

    Looking up each of them takes long in a large library, but few are not shown.
    """
    analysis, asset = models.PhotoAnalysis, models.Asset
    scored = select(func.count()).where(
        analysis.user_id == user_id, analysis.score.is_not(None)
    )
    ready = models.AssetStatus.READY
    others = [status for status in models.AssetStatus if status != ready]
    in_trash = and_(asset.status == ready, asset.trashed_at.is_not(None))
    hidden = 0
    for not_shown in (in_trash, asset.status.in_(others)):
        hidden += await db.scalar(
            select(func.count())
            .select_from(asset)
            .join(analysis, analysis.asset_id == asset.id)
            .where(asset.user_id == user_id, not_shown, analysis.score.is_not(None)),
            execution_options={"include_deleted": True},
        )
    return await db.scalar(scored) - hidden


async def load_suggestions(
    db: AsyncSession, user_id: UUID, asset_ids: Sequence[UUID] | Select
) -> dict[UUID, Suggestion]:
    analysis = models.PhotoAnalysis
    rows = await db.execute(
        select(analysis.asset_id, analysis.score).where(
            analysis.user_id == user_id,
            analysis.score.is_not(None),
            analysis.asset_id.in_(asset_ids),
        )
    )
    scores = {asset_id: score for asset_id, score in rows}
    if not scores:
        return {}
    # Opening one photo should not rank the whole library unless it can be a pick.
    limit = PICK_FROM
    if any(score >= PICK_FROM for score in scores.values()):
        limit = await pick_limit(db, user_id)
    return {id_: Suggestion(stars(s), s >= limit, s) for id_, s in scores.items()}


async def pick_condition(db: AsyncSession, user_id: UUID) -> ColumnElement[bool]:
    limit = await pick_limit(db, user_id)
    analysis = models.PhotoAnalysis
    return models.Asset.id.in_(
        select(analysis.asset_id).where(
            analysis.user_id == user_id, analysis.score >= limit
        )
    )


def stars_condition(
    user_id: UUID, minimum: int, project_id: UUID | None = None
) -> ColumnElement[bool]:
    """Photos with at least so many stars, of the user or, without a decision, the AI.

    For queries that join the links to projects and their metadata.
    """
    state, link = models.MetadataState, models.ProjectAsset
    analysis = models.PhotoAnalysis
    # Every photo with a score has at least one star.
    limits = [limit for limit, n in _STARS_FROM if n >= minimum]
    lowest = 0 if minimum <= 1 else min(limits, default=101)
    suggested = [
        func.coalesce(state.rating, 0) == 0,
        func.coalesce(state.picked, False).is_(False),
        func.coalesce(state.rejected, False).is_(False),
        models.Asset.id.in_(
            select(analysis.asset_id).where(
                analysis.user_id == user_id,
                analysis.score >= lowest,
            )
        ),
    ]
    if project_id is None:
        # The library shows the state in the project a photo was added to last.
        later = aliased(link)
        suggested.append(
            ~select(later.id)
            .where(
                later.asset_id == models.Asset.id,
                # Else SQLite reads all links of the account for each photo.
                belongs_to(later.user_id, user_id),
                later.added_at > link.added_at,
            )
            .correlate(models.Asset, link)
            .exists()
        )
    return or_(func.coalesce(state.rating, 0) >= minimum, and_(*suggested))


def is_rated(state: models.MetadataState) -> bool:
    return bool(state.rating or state.picked or state.rejected)


class Accepted(NamedTuple):
    changed: list[tuple[models.Asset, models.MetadataState]]
    #: Photos the user has rated already. They keep that.
    kept: int
    #: A rating belongs to a photo in a project.
    without_project: int


async def _links(
    db: AsyncSession, user_id: UUID, condition: ColumnElement[bool]
) -> list[tuple[models.Asset, models.ProjectAsset]]:
    rows = await db.execute(
        select(models.Asset, models.ProjectAsset)
        .join(models.ProjectAsset, models.ProjectAsset.asset_id == models.Asset.id)
        .where(
            models.Asset.user_id == user_id,
            models.ProjectAsset.user_id == user_id,
            models.ProjectAsset.removed_at.is_(None),
            condition,
        )
    )
    return [tuple(row) for row in rows]


async def accept(
    db: AsyncSession,
    user_id: UUID,
    asset_ids: Sequence[UUID],
    project_id: UUID | None = None,
) -> Accepted:
    """Take over the suggestions for photos without a rating of the user."""
    suggestions = await load_suggestions(db, user_id, asset_ids)
    if not suggestions:
        return Accepted([], 0, 0)
    chosen = models.ProjectAsset.asset_id.in_(suggestions)
    if project_id:
        chosen &= models.ProjectAsset.project_id == project_id
    links = await _links(db, user_id, chosen)
    # RAW and JPEG of one photo always have the same rating.
    pairs = {link.pair_id: suggestions[a.id] for a, link in links if link.pair_id}
    if pairs:
        known = {link.id for _, link in links}
        partners = await _links(db, user_id, models.ProjectAsset.pair_id.in_(pairs))
        links += [(a, link) for a, link in partners if link.id not in known]
    states = await ensure_states_for_links(db, [link for _, link in links])
    changed, kept = [], set()
    for asset, link in links:
        state = states[link.id]
        if is_rated(state):
            kept.add(asset.id)
            continue
        suggestion = pairs.get(link.pair_id) or suggestions[asset.id]
        state.rating, state.picked = suggestion.rating, suggestion.pick
        state.rating_basis = rating_basis(
            "ai", suggestion.rating, f"{suggestion.score} of 100 points"
        )
        changed.append((asset, state))
    linked = {asset.id for asset, _ in links}
    return Accepted(changed, len(kept), len(suggestions.keys() - linked))


async def take_back(
    db: AsyncSession, user_id: UUID, link_ids: Sequence[UUID]
) -> list[tuple[models.Asset, models.MetadataState]]:
    """Undo ``accept``. Photos without a rating were the only ones it changed."""
    links = await _links(db, user_id, models.ProjectAsset.id.in_(link_ids))
    states = await ensure_states_for_links(db, [link for _, link in links])
    for state in states.values():
        state.rating, state.picked, state.rating_basis = 0, False, None
    return [(asset, states[link.id]) for asset, link in links]
