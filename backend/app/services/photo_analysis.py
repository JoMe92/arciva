"""Describes, turns and judges imported photos with the help of an assistant."""

from __future__ import annotations

import asyncio
import logging
from collections import Counter
from collections.abc import Collection, Mapping, Sequence
from datetime import datetime, timezone
from typing import NamedTuple
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    case,
    delete,
    exists,
    func,
    not_,
    or_,
    select,
    text,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession

from .. import db as database
from .. import models, schemas
from ..db import SessionLocal
from ..deps import get_settings
from ..imaging import common_jpeg
from ..sql import one_of
from ..storage import PosixStorage
from . import ai_consent, assistants, photo_discard, photo_kinds, shown_records
from .annotations import write_photo_metadata
from .app_settings import get_app_setting, set_app_setting
from .derivatives import GRID_VARIANT, find_file, find_preview
from .pairing import find_partner, is_raw
from .photo_index import DESCRIPTION_TAG, index_photo, photo_description
from .photo_opinion import PhotoOpinion, look_at
from .photo_source import PHONE, UNKNOWN
from .photo_suggestions import WEIGHTS, opinion_of
from .shown_records import count_records
from .turning import turn_photos
from .upright import turn_unchecked, was_edited

logger = logging.getLogger("arciva.analysis")

MAX_ATTEMPTS = 3
POLL_SECONDS = 2
#: How long all photos of an account wait after the assistant was not available.
PAUSE_SECONDS = {assistants.SignedOut: 30, assistants.LimitReached: 900}
OTHER_PAUSE_SECONDS = 60
#: After the time a limit ends, as clocks differ a little.
RESET_MARGIN_SECONDS = 10
#: Until a photo is asked about again whose other file nobody has looked at yet.
LOOK_AGAIN_SECONDS = 300


class AnalysisSettings(NamedTuple):
    enabled: bool = False
    #: Why the photos wait, for the settings page.
    problem: str | None = None
    #: When the limit of the plan ends, in the ISO format.
    resets_at: str | None = None


def _key(user_id: UUID) -> str:
    return f"photo_analysis:{user_id}"


async def load_settings(db: AsyncSession, user_id: UUID) -> AnalysisSettings:
    return AnalysisSettings(**await get_app_setting(db, _key(user_id), {}))


async def require_switched_on(
    user_id: UUID, program: assistants.Program | None = None
) -> None:
    """Asked right before something is sent, as the work before it can take a while.

    Raises ``NotSwitchedOn``.
    """
    async with database.SessionLocal() as db:
        if not (await load_settings(db, user_id)).enabled or (
            program is not None and program != await assistants.selected(db, user_id)
        ):
            raise assistants.NotSwitchedOn("Please switch on the AI functions first.")


async def save_settings(
    db: AsyncSession, user_id: UUID, settings: AnalysisSettings
) -> None:
    await set_app_setting(db, _key(user_id), settings._asdict())


def score(opinion: PhotoOpinion) -> int:
    return round(sum(getattr(opinion, name) * w for name, w in WEIGHTS.items()))


async def queue_photos(
    db: AsyncSession, user_id: UUID, asset_ids: Sequence[UUID] | None = None
) -> int:
    """Let the assistant look at these photos, or at all it has not seen yet."""
    query = select(models.Asset.id).where(
        models.Asset.user_id == user_id,
        models.Asset.status == models.AssetStatus.READY,
        # Those of a phone may wait here until their kind is known, see `_next_photos`.
        ai_consent.may_wait(await ai_consent.load(db, user_id)),
        # Not `not_in`, which reads all photos that were seen for each imported one.
        ~exists().where(
            models.PhotoAnalysis.asset_id == models.Asset.id,
            models.PhotoAnalysis.status != models.AnalysisStatus.FAILED,
        ),
    )
    if asset_ids is not None:
        query = query.where(one_of(models.Asset.id, asset_ids))
    wanted = list(await db.scalars(query))
    if wanted:
        await db.execute(
            delete(models.PhotoAnalysis).where(
                models.PhotoAnalysis.user_id == user_id,
                models.PhotoAnalysis.status == models.AnalysisStatus.FAILED,
                one_of(models.PhotoAnalysis.asset_id, wanted),
            )
        )
        db.add_all(
            [models.PhotoAnalysis(asset_id=id_, user_id=user_id) for id_ in wanted]
        )
    return len(wanted)


def _unexplained() -> ColumnElement[bool]:
    """Judged by an earlier version, which kept no reasons."""
    return text(models.UNEXPLAINED)


async def count_unexplained(db: AsyncSession, user_id: UUID) -> int:
    analysis, asset = models.PhotoAnalysis, models.Asset
    query = (
        select(func.count())
        .select_from(analysis)
        .join(asset, asset.id == analysis.asset_id)
        .where(
            analysis.user_id == user_id,
            asset.status == models.AssetStatus.READY,
            ai_consent.may_see(await ai_consent.load(db, user_id)),
            _unexplained(),
        )
        # Otherwise the text of every analysis is searched.
        .with_hint(analysis, f"INDEXED BY {models.UNEXPLAINED_ANALYSES}", "sqlite")
    )
    return await db.scalar(query) or 0


async def _with_partners(
    db: AsyncSession, user_id: UUID, asset_ids: Sequence[UUID]
) -> list[UUID]:
    """Both files of a RAW and JPEG pair have the same result."""
    assets = await db.scalars(
        select(models.Asset).where(
            models.Asset.user_id == user_id, one_of(models.Asset.id, asset_ids)
        )
    )
    partners = [await find_partner(db, asset) for asset in assets.all()]
    return [*asset_ids, *(partner.id for partner in partners if partner)]


async def judge_again(
    db: AsyncSession, user_id: UUID, asset_ids: Sequence[UUID] | None = None
) -> int:
    """Let the assistant look once more at these photos, or at all that were judged
    without reasons. What is known about them stays until then."""
    if asset_ids is not None:
        asset_ids = await _with_partners(db, user_id, asset_ids)
    analysis = models.PhotoAnalysis
    ready = select(models.Asset.id).where(
        models.Asset.user_id == user_id,
        models.Asset.status == models.AssetStatus.READY,
        ai_consent.may_wait(await ai_consent.load(db, user_id)),
    )
    done = await db.execute(
        update(analysis)
        .where(
            analysis.user_id == user_id,
            analysis.status == models.AnalysisStatus.DONE,
            analysis.asset_id.in_(ready),
            (
                _unexplained()
                if asset_ids is None
                else one_of(analysis.asset_id, asset_ids)
            ),
        )
        .values(
            status=models.AnalysisStatus.WAITING,
            attempts=0,
            error=None,
            queued_at=datetime.now(timezone.utc),
        )
        .execution_options(synchronize_session=False)
    )
    return done.rowcount


async def queue_imported(db: AsyncSession, asset: models.Asset) -> None:
    if (await load_settings(db, asset.user_id)).enabled:
        await queue_photos(db, asset.user_id, [asset.id])
        await db.commit()


async def queue_answered(
    db: AsyncSession, user_id: UUID, asset_ids: Sequence[UUID]
) -> None:
    """The user has said where these photos come from, so the AI may see them now, or as
    soon as their kind is known."""
    if asset_ids and (await load_settings(db, user_id)).enabled:
        await queue_photos(db, user_id, asset_ids)
        await db.commit()


async def forget_waiting(
    db: AsyncSession, user_id: UUID, which: ColumnElement[bool] | None = None
) -> None:
    """Take photos out of the queue: all, or those of a condition on ``Asset``."""
    analysis = models.PhotoAnalysis
    waiting = [
        analysis.user_id == user_id,
        analysis.status == models.AnalysisStatus.WAITING,
    ]
    if which is not None:
        waiting.append(
            analysis.asset_id.in_(
                select(models.Asset.id)
                .where(models.Asset.user_id == user_id, which)
                .execution_options(include_deleted=True)
            )
        )
    # Those that wait for a second look keep the result of the first.
    await db.execute(
        update(analysis)
        .where(*waiting, analysis.finished_at.is_not(None))
        .values(status=models.AnalysisStatus.DONE)
        .execution_options(synchronize_session=False)
    )
    await db.execute(
        delete(analysis).where(*waiting).execution_options(synchronize_session=False)
    )


async def allow_phone(
    db: AsyncSession, user_id: UUID, consent: schemas.PhoneConsent
) -> None:
    """What the user says about the photos of a phone. It counts at once, also for those
    that wait. Photos that are allowed from now on are only looked at on request."""
    await ai_consent.save(db, user_id, consent)
    await forget_waiting(db, user_id, not_(ai_consent.may_wait(consent)))


async def count_photos(
    db: AsyncSession, user_id: UUID
) -> dict[models.AnalysisStatus | None, int]:
    """Photos by the state of their analysis; ``None`` are those without one.

    Photos of a phone that the AI may not see are in none of these numbers, unless it
    has seen them already.
    """
    analysis = models.PhotoAnalysis
    found = await count_records(db, user_id, analysis, (analysis.status,))
    counts: dict[models.AnalysisStatus | None, int] = {
        status: count for (status,), count in found.items()
    }
    # A photo that arrives between the questions counts next time.
    if new := max(0, await shown_records.count_photos(db, user_id) - found.total()):
        counts[None] = new
    for status, hidden in (await _count_hidden(db, user_id)).items():
        counts[status] = max(0, counts.get(status, 0) - hidden)
    return counts


async def _count_hidden(
    db: AsyncSession, user_id: UUID
) -> dict[models.AnalysisStatus | None, int]:
    consent = await ai_consent.load(db, user_id)
    if consent == "yes":
        return {}
    analysis, asset = models.PhotoAnalysis, models.Asset
    rows = await db.execute(
        select(analysis.status, func.count())
        .select_from(asset)
        .outerjoin(analysis, analysis.asset_id == asset.id)
        .where(
            asset.user_id == user_id,
            asset.status == models.AssetStatus.READY,
            or_(asset.source.in_((PHONE, UNKNOWN)), asset.needs_consent.is_not(None)),
            not_(ai_consent.may_see(consent)),
        )
        .group_by(analysis.status)
    )
    return {
        status: count for status, count in rows if status != models.AnalysisStatus.DONE
    }


async def apply_opinion(
    db: AsyncSession, asset_id: UUID, opinion: PhotoOpinion
) -> None:
    """Store what the assistant found, without replacing anything a person did."""
    analysis = await db.get_one(models.PhotoAnalysis, asset_id)
    asset = await db.get_one(models.Asset, asset_id, populate_existing=True)
    turned = 0
    # Whoever turned or edited the photo looked at it.
    if opinion.quarters and not asset.turn and not await was_edited(db, asset_id):
        if await turn_photos(db, [asset_id], opinion.quarters, user_id=asset.user_id):
            turned = opinion.quarters
        asset = await db.get_one(models.Asset, asset_id, populate_existing=True)

    new_description = None
    # An empty caption can be the wish of the user, too.
    if "caption" not in (asset.texts or {}) and not photo_description(
        asset.metadata_json
    ):
        new_description = opinion.description
        asset.metadata_json = {
            **(asset.metadata_json or {}),
            DESCRIPTION_TAG: new_description,
        }
        index_photo(asset)
    if analysis.description not in (None, opinion.description):
        # The search has to learn the new one.
        await db.execute(
            delete(models.PhotoVector).where(models.PhotoVector.asset_id == asset_id)
        )
    analysis.status = models.AnalysisStatus.DONE
    analysis.description = opinion.description
    analysis.search_words = opinion.search_words
    # A suggestion. The ratings themselves belong to the user.
    analysis.score = score(opinion)
    analysis.details = {
        **{name: getattr(opinion, name) for name in WEIGHTS},
        "weights": WEIGHTS,
        "intent": opinion.intent,
        "reasons": opinion.reasons,
        "improve": opinion.improve,
        "judge": opinion.judge or assistants.judge(),
    }
    analysis.discard = None
    if opinion.worth and asset.source == PHONE:
        analysis.discard = opinion.worth.missed
        analysis.details["discard"] = photo_discard.as_details(opinion.worth)
        await photo_kinds.said_by_ai(db, asset, opinion.worth.kind)
    analysis.turned = turned or analysis.turned or 0
    analysis.error = None
    now = datetime.now(timezone.utc)
    analysis.finished_at = opinion.judged_at or now
    # The stars it suggests are shown, too.
    asset.changed_at = now
    await db.commit()
    await write_photo_metadata(asset, None, new_description, opinion_of(analysis))


def _is_wide(asset: models.Asset) -> bool:
    return (asset.width or 0) > (asset.height or 0)


def _quarters_like(
    asset: models.Asset, partner: models.Asset, turned: int | None
) -> int:
    """How to turn a photo whose other file was turned by the assistant."""
    # Whoever turned the other file since then did not agree.
    if not turned or partner.turn != turned:
        return 0
    # Upright already, if only the other file had lost the note of the camera.
    if turned % 2 and _is_wide(asset) == _is_wide(partner):
        return 0
    return turned


async def _opinion_of_partner(
    db: AsyncSession, asset: models.Asset
) -> PhotoOpinion | None:
    """What the assistant found in the other file of a RAW and JPEG pair."""
    partner = await find_partner(db, asset)
    known = partner and await db.get(models.PhotoAnalysis, partner.id)
    if not partner or not known or known.status != models.AnalysisStatus.DONE:
        return None
    details = known.details or {}
    if not known.description or not details.get("reasons"):
        return None
    own = await db.get(models.PhotoAnalysis, asset.id)
    if own and own.finished_at and (own.details or {}).get("reasons"):
        # Somebody wants another opinion, not the one from before.
        if not known.finished_at or known.finished_at < own.queued_at:
            return None
    return PhotoOpinion(
        description=known.description,
        search_words=known.search_words or [],
        quarters=_quarters_like(asset, partner, known.turned),
        **{name: details[name] for name in WEIGHTS},
        intent=details.get("intent") or "",
        reasons=details["reasons"],
        improve=details.get("improve") or [],
        judge=details.get("judge"),
        judged_at=known.finished_at,
        worth=photo_discard.worth_of(known),
    )


async def _may_start(
    db: AsyncSession, asset: models.Asset, running: Collection[UUID]
) -> UUID | None:
    """The JPEG if both files wait. The RAW file takes over its result afterwards.

    ``None`` as long as the assistant looks at the photo or at its other file.
    """
    partner = await find_partner(db, asset)
    if asset.id in running or (partner and partner.id in running):
        return None
    if partner and is_raw(asset):
        known = await db.get(models.PhotoAnalysis, partner.id)
        waits = known and known.status == models.AnalysisStatus.WAITING
        if waits and await ai_consent.allows(db, partner):
            return partner.id
    return asset.id


class LooksLater(Exception):
    """Nobody knows yet what the other file of the shot shows. Only this photo waits."""


async def _still_waits(db: AsyncSession, asset_id: UUID) -> bool:
    """Whether nobody has switched the AI functions off since the photo was chosen."""
    analysis = await db.get(models.PhotoAnalysis, asset_id)
    if analysis is None or analysis.status != models.AnalysisStatus.WAITING:
        return False
    return (await load_settings(db, analysis.user_id)).enabled


async def analyze(asset_id: UUID, program: assistants.Program | None = None) -> None:
    """Raises ``NotReady`` if all photos should wait."""
    assistants.nobody_waits.set(True)
    async with SessionLocal() as db:
        asset = await db.get(models.Asset, asset_id)
        if asset is None:
            return
        user_id = asset.user_id
        program = program or await assistants.selected(db, user_id)
        # The model here finds more than the assistant, which then sees an upright photo.
        if not await was_edited(db, asset_id):
            await turn_unchecked(db, asset)
            await db.refresh(asset)
        storage = PosixStorage.from_env()
        file = find_file(asset, GRID_VARIANT, storage) or find_preview(asset, storage)
        opinion = await _opinion_of_partner(db, asset)
    error = "The photo has no preview."
    jpeg = None
    if file and not opinion:
        try:
            data = await asyncio.to_thread(file[1].read_bytes)
            # Convert before the final consent check, even on a slow server.
            jpeg = (
                await asyncio.to_thread(common_jpeg, data)
                if program == "codex"
                else data
            )
        except (OSError, ValueError) as exc:
            error = str(exc)
            logger.warning("analyze: asset=%s not read: %s", asset_id, error)
    # Last, as turning and reading can take a while.
    async with SessionLocal() as db:
        asset = await db.get(models.Asset, asset_id)
        if asset is None or not await _still_waits(db, asset_id):
            return
        if not await ai_consent.allows(db, asset):
            if await ai_consent.may_be_allowed(db, asset):
                raise LooksLater
            await forget_waiting(db, user_id, models.Asset.id == asset_id)
            await db.commit()
            return
        of_phone = asset.source == PHONE
        if program != await assistants.selected(db, user_id):
            return
    if jpeg:
        try:
            opinion = await look_at(
                jpeg, user_id=user_id, of_phone=of_phone, program=program
            )
        except (OSError, ValueError, asyncio.TimeoutError) as exc:
            error = str(exc) or "The answer took too long."
            logger.warning("analyze: asset=%s failed: %s", asset_id, error)
    async with SessionLocal() as db:
        analysis = await db.get(models.PhotoAnalysis, asset_id)
        # Switched off, or deleted in the meantime.
        if (
            analysis is None
            or analysis.status != models.AnalysisStatus.WAITING
            or await db.get(models.Asset, asset_id) is None
            or program != await assistants.selected(db, user_id)
        ):
            return
        if opinion:
            try:
                await apply_opinion(db, asset_id, opinion)
                return
            except Exception:
                # Counts as an attempt, or the photo would use up the plan forever.
                logger.exception("analyze: asset=%s not stored", asset_id)
                await db.rollback()
                await db.refresh(analysis)
                error = "The result could not be stored."
        analysis.attempts += 1
        analysis.error = error
        if analysis.attempts >= MAX_ATTEMPTS or not file:
            # A second look that fails does not take away the first.
            analysis.status = (
                models.AnalysisStatus.DONE
                if analysis.finished_at
                else models.AnalysisStatus.FAILED
            )
        await db.commit()


def _pause(problem: assistants.NotReady) -> float:
    pause = PAUSE_SECONDS.get(type(problem), OTHER_PAUSE_SECONDS)
    if isinstance(problem, assistants.LimitReached) and problem.resets_at:
        left = (problem.resets_at - datetime.now(timezone.utc)).total_seconds()
        # Not the whole time: a larger plan can end the limit earlier.
        pause = min(pause, max(left, 0) + RESET_MARGIN_SECONDS)
    return pause


async def _set_problem(
    user_id: UUID,
    problem: assistants.NotReady | None,
    program: assistants.Program | None = None,
) -> None:
    text = str(problem) if problem else None
    reset = getattr(problem, "resets_at", None)
    resets_at = reset.isoformat() if reset else None
    async with SessionLocal() as db:
        settings = await load_settings(db, user_id)
        if (settings.problem, settings.resets_at) != (text, resets_at):
            if program is not None:
                await assistants.lock_choice(db, user_id)
                if program != await assistants.selected(db, user_id):
                    return
            settings = settings._replace(problem=text, resets_at=resets_at)
            # In one step, or it could undo that somebody switches off meanwhile.
            stored = models.AppSetting
            await db.execute(
                update(stored)
                .where(
                    stored.key == _key(user_id),
                    stored.value["enabled"].as_boolean(),
                )
                .values(value=settings._asdict())
                .execution_options(synchronize_session=False)
            )
            await db.commit()


class _Look(NamedTuple):
    user_id: UUID
    task: asyncio.Task[None]


# A plan limit on one program must not delay the other one.
_PauseKey = UUID | tuple[UUID, assistants.Program]


async def _next_photos(
    paused: Collection[_PauseKey], running: Mapping[UUID, _Look]
) -> list[tuple[UUID, UUID, assistants.Program]]:
    """As many as there are free places, with their users."""
    chosen: dict[UUID, tuple[UUID, assistants.Program]] = {}
    waiting = [id_ for id_ in paused if isinstance(id_, UUID)]
    at_once = get_settings().ai_photos_at_once
    async with SessionLocal() as db:
        users = await db.scalars(
            select(models.PhotoAnalysis.user_id).where(_WAITING).distinct()
        )
        busy = Counter(look.user_id for look in running.values())
        # Those with the fewest first, so that a large import does not block the others.
        for user_id in sorted(set(users), key=lambda id_: busy[id_]):
            free = at_once - len(running) - len(chosen)
            if free <= 0:
                break
            settings = await load_settings(db, user_id)
            if not settings.enabled:
                continue
            program = await assistants.selected(db, user_id)
            if (user_id, program) in paused:
                continue
            if settings.problem:
                # One is enough to find out whether there are answers again.
                if busy[user_id]:
                    continue
                free = 1
            of_phone = models.Asset.source == PHONE
            consent = await ai_consent.load(db, user_id)
            assets = await db.scalars(
                select(models.Asset)
                .join(
                    models.PhotoAnalysis,
                    models.PhotoAnalysis.asset_id == models.Asset.id,
                )
                .where(
                    _WAITING,
                    models.PhotoAnalysis.user_id == user_id,
                    models.Asset.id.not_in([*running, *waiting]),
                    ai_consent.may_see(consent),
                )
                # A phone has thousands of photos, and the newest matter most.
                .order_by(
                    case((of_phone, 1), else_=0),
                    models.PhotoAnalysis.attempts,
                    case((of_phone, models.Asset.taken_at)).desc().nulls_last(),
                    models.PhotoAnalysis.queued_at,
                )
                # The other files of pairs may be among them.
                .limit(free * 2 + len(running))
            )
            for asset in assets.all():
                if id_ := await _may_start(db, asset, {*running, *chosen}):
                    chosen[id_] = user_id, program
                    free -= 1
                if not free:
                    break
    return [(user, id_, program) for id_, (user, program) in chosen.items()]


_WAITING = models.PhotoAnalysis.status == models.AnalysisStatus.WAITING


async def _analyze_for(
    user_id: UUID,
    asset_id: UUID,
    program: assistants.Program,
    paused_until: dict[_PauseKey, float],
) -> None:
    """Look at one photo. All photos of the user wait if there are no answers.

    `paused_until` has a key per account and program, or per waiting photo.
    """
    clock = asyncio.get_running_loop().time
    key = user_id, program
    try:
        await analyze(asset_id, program)
    except LooksLater:
        paused_until[asset_id] = clock() + LOOK_AGAIN_SECONDS
        return
    except Exception as exc:
        pause: float = OTHER_PAUSE_SECONDS
        if isinstance(exc, assistants.NotReady):
            pause = _pause(exc)
        else:
            logger.error("analyze: asset=%s failed", asset_id, exc_info=exc)
        # Others that run at the same time may know better how long it takes.
        until = max(paused_until.get(key, 0), clock() + pause)
        paused_until[key] = until
        if isinstance(exc, assistants.NotReady):
            await _set_problem(user_id, exc, program)
        return
    # A late answer to an earlier question does not end the pause.
    if paused_until.get(key, 0) <= clock():
        await _set_problem(user_id, None, program)


async def start_waiting(
    paused_until: dict[_PauseKey, float], running: dict[UUID, _Look]
) -> None:
    """Give the free places to the next photos."""
    for asset_id in [id_ for id_, look in running.items() if look.task.done()]:
        if error := running.pop(asset_id).task.exception():
            logger.error("analyze: asset=%s failed", asset_id, exc_info=error)
    if len(running) >= get_settings().ai_photos_at_once:
        return
    now = asyncio.get_running_loop().time()
    for id_ in [id_ for id_, until in paused_until.items() if until <= now]:
        del paused_until[id_]
    paused = set(paused_until)
    for user_id, asset_id, program in await _next_photos(paused, running):
        task = asyncio.create_task(
            _analyze_for(user_id, asset_id, program, paused_until)
        )
        running[asset_id] = _Look(user_id, task)


async def analyze_forever() -> None:
    """Runs beside the jobs of the worker, so that imports never wait for an answer."""
    paused_until: dict[_PauseKey, float] = {}
    running: dict[UUID, _Look] = {}
    try:
        while True:
            try:
                await start_waiting(paused_until, running)
            except Exception:
                logger.exception("analyze_forever: next attempt follows")
                await asyncio.sleep(POLL_SECONDS)
            if running:
                # The next photo starts at once, not when the slowest one is done.
                await asyncio.wait(
                    [look.task for look in running.values()],
                    timeout=POLL_SECONDS,
                    return_when=asyncio.FIRST_COMPLETED,
                )
            else:
                await asyncio.sleep(POLL_SECONDS)
    finally:
        tasks = [look.task for look in running.values()]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
