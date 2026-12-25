"""What the page about the devices shows: who helps, and what there is to do."""

from __future__ import annotations

import re
import socket
from collections import defaultdict
from uuid import UUID

from sqlalchemy import Select, false, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..version import VERSION
from . import helpers
from .leases import SERVER, aware, now
from .shared_work import KINDS

#: More names would only be a long list.
_MOST_NAMES = 5


class _Numbers:
    """All counts, read at once."""

    def __init__(self) -> None:
        self.in_work: defaultdict[tuple[str, str], int] = defaultdict(int)
        self.done: defaultdict[tuple[str, str], int] = defaultdict(int)
        self.seconds: dict[tuple[str, str], float] = {}


async def _numbers(db: AsyncSession) -> _Numbers:
    found, lease, day = _Numbers(), models.Lease, models.WorkDay
    rows = await db.execute(
        select(lease.kind, lease.helper_id, func.count())
        .where(lease.expires_at > now())
        .group_by(lease.kind, lease.helper_id)
    )
    for kind, helper_id, count in rows:
        found.in_work[kind, str(helper_id or SERVER)] = count
    today = now().astimezone().strftime("%Y-%m-%d")
    for row in await db.scalars(select(day).where(day.day == today)):
        found.done[row.kind, row.worker] = row.done
        found.seconds[row.kind, row.worker] = row.seconds
    return found


def _state(helper: models.Helper, work: list[schemas.HelperWorkOut]) -> str:
    seen = aware(helper.last_seen_at)
    if seen is None or now() - seen > helpers.PRESENT:
        return "away"
    if not helpers.fits(helper.version, helper.source):
        return "outdated"
    if helper.paused:
        return "paused"
    if any(one.in_work for one in work):
        return "working"
    wanted = [one for one in work if one.enabled]
    if wanted and all(one.rests_until for one in wanted):
        return "resting"
    return "ready"


async def _helpers(db: AsyncSession, numbers: _Numbers) -> list[schemas.HelperOut]:
    works: defaultdict[UUID, list[models.HelperWork]] = defaultdict(list)
    for row in await db.scalars(select(models.HelperWork)):
        works[row.helper_id].append(row)
    rows = await db.scalars(select(models.Helper).order_by(models.Helper.created_at))
    found = []
    for helper in rows:
        work = []
        for row in sorted(
            works[helper.id], key=lambda row: list(KINDS).index(row.kind)
        ):
            rests = aware(row.rests_until)
            rests = rests if rests and rests > now() else None
            key = (row.kind, str(helper.id))
            work.append(
                schemas.HelperWorkOut(
                    kind=row.kind,
                    enabled=row.enabled,
                    in_work=numbers.in_work[key],
                    done_today=numbers.done[key],
                    rests_until=rests,
                    problem=row.problem if row.failures else None,
                )
            )
        found.append(
            schemas.HelperOut(
                id=helper.id,
                name=helper.name,
                system=helper.system,
                version=helper.version,
                ip_address=helper.ip_address,
                state=_state(helper, work),
                created_at=aware(helper.created_at),
                last_seen_at=aware(helper.last_seen_at),
                can_be_woken=bool(helper.hardware_address),
                wakes=bool(helper.wakes),
                woken_at=aware(helper.woken_at),
                work=work,
            )
        )
    return found


def _failed(kind: str) -> Select[tuple[models.Asset]]:
    asset = models.Asset
    if kind == helpers.RECOGNIZE:
        return select(asset).join(
            models.PhotoScan,
            (models.PhotoScan.asset_id == asset.id)
            & (models.PhotoScan.status == models.AnalysisStatus.FAILED),
        )
    if kind in (helpers.RENDER, helpers.COMBINE):
        # The export itself says what is missing in it, and a merged photo does so too.
        return select(asset).where(false())
    trouble = models.WorkTrouble
    return select(asset).join(
        trouble,
        (trouble.subject_id == asset.id)
        & (trouble.kind == kind)
        & trouble.failed.is_(True),
    )


def _seconds_left(kind: str, left: int, numbers: _Numbers) -> int | None:
    """From how long each took lately, and how many are worked on at once."""
    rate = sum(
        count / seconds
        for (of_kind, worker), count in numbers.in_work.items()
        if of_kind == kind and (seconds := numbers.seconds.get((kind, worker)))
    )
    return round(left / rate) if rate and left else None


async def _work(
    db: AsyncSession, kind: str, numbers: _Numbers, owner_id: UUID
) -> schemas.WorkOut:
    everything = {"include_deleted": True}
    failed = await db.scalar(
        select(func.count()).select_from(_failed(kind).subquery()),
        execution_options=everything,
    )
    photos = await db.scalars(
        _failed(kind)
        .where(models.Asset.user_id == owner_id)
        .order_by(models.Asset.created_at.desc())
        .limit(_MOST_NAMES)
    )
    left = await db.scalar(
        select(func.count()).select_from(
            KINDS[kind].waiting().order_by(None).subquery()
        ),
        execution_options=everything,
    )
    left = left or 0
    if kind == helpers.DEVELOP:
        # They still are not developed, but nobody tries it again.
        left -= failed or 0
    in_work = sum(n for (of_kind, _), n in numbers.in_work.items() if of_kind == kind)
    return schemas.WorkOut(
        kind=kind,
        waiting=max(0, left - in_work),
        in_work=in_work,
        in_work_here=numbers.in_work[kind, SERVER],
        done_today=sum(n for (k, _), n in numbers.done.items() if k == kind),
        done_today_here=numbers.done[kind, SERVER],
        failed=failed or 0,
        failed_photos=[
            schemas.BrokenPhoto(asset_id=photo.id, name=photo.original_filename)
            for photo in photos
        ],
        seconds_left=_seconds_left(kind, left, numbers),
    )


def _server_name() -> str:
    """Empty in a container, which only has a random number for a name."""
    name = socket.gethostname().split(".")[0]
    return "" if re.fullmatch(r"[0-9a-f]{12}", name) else name


async def overview(db: AsyncSession, owner_id: UUID) -> schemas.DevicesOut:
    numbers = await _numbers(db)
    return schemas.DevicesOut(
        name=_server_name(),
        version=VERSION,
        server_helps=await helpers.server_helps_along(db),
        helpers=await _helpers(db, numbers),
        work=[await _work(db, kind, numbers, owner_id) for kind in KINDS],
    )
