"""Keeps the answers of the search by meaning for some minutes.

A phone ends the connection when somebody looks at another app. The search goes on
without it, and whoever asks the same again gets the answer, or waits for the search
that runs.
Only in memory: there is one server process, and after a restart, a new search is right.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import OrderedDict
from collections.abc import Collection, Coroutine, Hashable
from datetime import date
from functools import partial
from typing import Any, NamedTuple
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from .. import db as database
from ..schemas import SourceFilter
from . import photo_scan, photo_search, search_settings
from .photo_search import Found

logger = logging.getLogger("arciva.search")

KEEP_SECONDS = 600
MAX_ANSWERS = 200


class Question(NamedTuple):
    """Everything that decides about the answer, except for the photos themselves."""

    user_id: UUID
    text: str
    project_id: UUID | None
    without: frozenset[str]
    source: SourceFilter | None
    #: Who may read the descriptions, and what is known about the look of the photos.
    settings: Hashable
    #: For "yesterday" and the like.
    day: date


_running: dict[Question, asyncio.Task[Found]] = {}
#: With the time until which each counts, the oldest first.
_answers: OrderedDict[Question, tuple[float, Found]] = OrderedDict()


def forget_all() -> None:
    _running.clear()
    _answers.clear()


def _remembered(question: Question) -> Found | None:
    now = time.monotonic()
    while _answers and next(iter(_answers.values()))[0] <= now:
        _answers.popitem(last=False)
    known = _answers.get(question)
    return known[1] if known else None


def _finish(question: Question, task: asyncio.Task[Found]) -> None:
    if _running.get(question) is task:
        del _running[question]
    if task.cancelled():
        return
    if error := task.exception():
        # Perhaps nobody waits for it any more.
        logger.info("search: failed, %s", type(error).__name__)
        return
    found = task.result()
    # The others take no time worth mentioning, or are worth another try.
    if not found.by_ai or found.problem:
        return
    _answers[question] = (time.monotonic() + KEEP_SECONDS, found)
    if len(_answers) > MAX_ANSWERS:
        _answers.popitem(last=False)


async def _answer(question: Question, search: Coroutine[Any, Any, Found]) -> Found:
    known, task = _remembered(question), _running.get(question)
    if known or task:
        search.close()
    if known:
        return known
    if task is None:
        task = _running[question] = asyncio.create_task(search)
        task.add_done_callback(partial(_finish, question))
    # Whoever leaves only ends the own waiting.
    return await asyncio.shield(task)


async def _search(
    user_id: UUID,
    text: str,
    project_id: UUID | None,
    without: frozenset[str],
    may_ask: bool,
    source: SourceFilter | None,
) -> Found:
    # That of the request ends with it.
    async with database.SessionLocal() as db:
        return await photo_search.find_photos(
            db,
            user_id,
            text,
            project_id,
            without=without,
            may_ask=may_ask,
            source=source,
        )


async def find_photos(
    db: AsyncSession,
    user_id: UUID,
    text: str,
    project_id: UUID | None = None,
    *,
    without: Collection[str] = (),
    may_ask: bool = True,
    source: SourceFilter | None = None,
) -> Found:
    """Like `photo_search.find_photos`, but the same question is only searched once.

    Whether the user may see the project has to be checked before.
    """
    # Whether it may begin by itself does not change what is found.
    asked = (await search_settings.load(db, user_id))._replace(by_itself=None)
    seen = await photo_scan.load_settings(db, user_id)
    question = Question(
        user_id,
        text,
        project_id,
        frozenset(without),
        source,
        (may_ask, asked, asked.chosen, seen.things, seen.people),
        date.today(),
    )
    # The search can take minutes, and other requests need the connection.
    await db.close()
    return await _answer(
        question,
        _search(user_id, text, project_id, question.without, may_ask, source),
    )
