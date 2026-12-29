from __future__ import annotations

import asyncio
import re
from datetime import datetime, timezone
from math import ceil
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import (
    agent,
    ai_consent,
    assistants,
    codex_login,
    photo_analysis,
    photo_discard,
    photo_search,
    picture_search,
    photo_suggestions,
    photo_vectors,
    search_answers,
    search_settings,
    text_service,
)
from ..services.annotations import write_later
from ..sql import one_of
from ..utils.projects import ensure_project_access

#: The first words are those that matter most.
NOTE_WORDS = 7
#: Printable, as it becomes part of a header.
_SERVICE_KEY = re.compile(r"[!-~]{12,500}")

router = APIRouter(prefix="/v1/ai", tags=["ai"])


def _check_account(shown: UUID | None, user: models.User) -> None:
    """What somebody allows must not count for another account."""
    if shown not in (None, user.id):
        raise HTTPException(
            409, "Another account is logged in by now. Please reload the page."
        )


async def _state(db: AsyncSession, user: models.User) -> schemas.AiState:
    settings = await photo_analysis.load_settings(db, user.id)
    counts = await photo_analysis.count_photos(db, user.id)
    search = await search_settings.load(db, user.id)
    program = search.program
    assert program is not None
    programs = [
        schemas.AiProgramOption(
            id=item,
            name=assistants.name(item),
            company=assistants.company(item),
            installed=assistants.installed(item),
        )
        for item in assistants.PROGRAMS
    ]
    installed = next(item.installed for item in programs if item.id == program)
    service_reads = search.key and (search.prepare or search.chosen == "service")
    # Asking takes a moment. While photos are analyzed, the worker notices a sign-out.
    known = settings.enabled and settings.problem is None
    done = counts.get(models.AnalysisStatus.DONE, 0)
    described = settings.enabled and done > 0
    by_look = await picture_search.is_ready(db, user.id)
    return schemas.AiState(
        program_id=program,
        programs=programs,
        program=assistants.name(program),
        company=assistants.company(program),
        installed=installed,
        search_company=(
            assistants.company(search.chosen)
            if search.chosen not in (program, "service")
            else None
        ),
        search_service=text_service.name() if service_reads else None,
        can_search=described or by_look,
        # Alone, the look costs nothing.
        searches_by_itself=search.starts_by_itself if described else by_look,
        signed_in=installed and (known or await assistants.signed_in(user.id, program)),
        sign_in_command=(
            assistants.sign_in_command(user.id, program) if installed else None
        ),
        enabled=settings.enabled,
        problem=settings.problem,
        resets_at=settings.resets_at,
        new=counts.get(None, 0),
        waiting=counts.get(models.AnalysisStatus.WAITING, 0),
        done=done,
        failed=counts.get(models.AnalysisStatus.FAILED, 0),
        unexplained=await photo_analysis.count_unexplained(db, user.id),
        phone=await ai_consent.load(db, user.id),
        phone_answered=await ai_consent.is_answered(db, user.id),
    )


async def working_state(db: AsyncSession, user: models.User) -> schemas.AiState | None:
    """Nothing if the assistant is off, or if one has to ask it whether it answers."""
    settings = await photo_analysis.load_settings(db, user.id)
    if not settings.enabled or settings.problem:
        return None
    return await _state(db, user)


async def _require_enabled(db: AsyncSession, user: models.User) -> None:
    if not (await photo_analysis.load_settings(db, user.id)).enabled:
        raise HTTPException(409, "Please switch on the AI functions first.")


@router.get("", response_model=schemas.AiState)
async def get_state(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiState:
    return await _state(db, user)


@router.post("/codex/sign-in")
async def start_codex_sign_in(
    body: schemas.CodexSignIn,
    response: Response,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.CodexDeviceCode:
    _check_account(body.account, user)
    if not assistants.installed("codex"):
        raise HTTPException(409, "Codex is not installed on the server.")
    # Do not keep a connection while Codex contacts OpenAI.
    await db.commit()
    attempt, code = await codex_login.start(user.id)
    if code is None:
        raise HTTPException(409, "Already signed in to Codex. Please reload the page.")
    if not code:
        raise HTTPException(
            502, "Codex could not start the sign-in. Try again or use the command."
        )
    response.headers["Cache-Control"] = "no-store"
    return schemas.CodexDeviceCode(id=attempt, code=code)


@router.get("/codex/sign-in/{attempt}")
async def waiting_for_codex(
    attempt: UUID, response: Response, user: models.User = Depends(get_current_user)
) -> bool:
    response.headers["Cache-Control"] = "no-store"
    return codex_login.pending(user.id, attempt)


@router.delete("/codex/sign-in/{attempt}", status_code=204)
async def cancel_codex_sign_in(
    attempt: UUID, user: models.User = Depends(get_current_user)
) -> None:
    await codex_login.cancel(user.id, attempt)


@router.put("/program", response_model=schemas.AiState)
async def choose_program(
    body: schemas.AiProgramChoice,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiState:
    _check_account(body.account, user)
    if not assistants.installed(body.program):
        raise HTTPException(409, f"{assistants.name(body.program)} is not installed.")
    await assistants.lock_choice(db, user.id)
    if (await photo_analysis.load_settings(db, user.id)).enabled:
        raise HTTPException(
            409, "Switch off the AI functions before changing programs."
        )
    await assistants.select_program(db, user.id, body.program)
    await db.commit()
    return await _state(db, user)


@router.put("", response_model=schemas.AiState)
async def switch(
    body: schemas.AiSwitch,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiState:
    """Switches the AI functions on or off."""
    _check_account(body.account, user)
    if body.enabled:
        program = await assistants.selected(db, user.id)
        if body.program and program != body.program:
            raise HTTPException(409, "The AI program changed. Please reload the page.")
        await db.commit()
        if not await assistants.signed_in(user.id, program):
            raise HTTPException(
                409, f"Please sign in to {assistants.name(program)} first."
            )
    await assistants.lock_choice(db, user.id)
    if body.enabled and program != await assistants.selected(db, user.id):
        raise HTTPException(409, "The AI program changed. Please reload the page.")
    await photo_analysis.save_settings(
        db, user.id, photo_analysis.AnalysisSettings(enabled=body.enabled)
    )
    if not body.enabled:
        await photo_analysis.forget_waiting(db, user.id)
    await db.commit()
    if not body.enabled:
        agent.stop_all(user.id, agent.SWITCHED_OFF)
    return await _state(db, user)


@router.put("/phone", response_model=schemas.AiState)
async def allow_phone_photos(
    body: schemas.AiPhone,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiState:
    """Whether the AI may see the photos of a phone. It can be said before the AI
    functions are switched on."""
    _check_account(body.account, user)
    await photo_analysis.allow_phone(db, user.id, body.consent)
    await db.commit()
    # What they tell from now on needs this answer the next time, too.
    agent.allow(user.id, body.consent)
    return await _state(db, user)


@router.post("/photos", response_model=schemas.AiState, status_code=202)
async def analyze_library(
    body: schemas.AiAnalyze | None = None,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiState:
    """Has photos looked at that were not yet, or again."""
    await _require_enabled(db, user)
    wanted = body or schemas.AiAnalyze()
    if wanted.again:
        await photo_analysis.judge_again(db, user.id, wanted.asset_ids)
    if not wanted.again or wanted.asset_ids:
        await photo_analysis.queue_photos(db, user.id, wanted.asset_ids)
    await db.commit()
    return await _state(db, user)


@router.get("/photos/{asset_id}", response_model=schemas.AiOpinion)
async def get_opinion(
    asset_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiOpinion:
    """What the suggested rating of a photo is based on."""
    analysis = await db.get(models.PhotoAnalysis, asset_id)
    opinion = (
        photo_suggestions.opinion_of(analysis)
        if analysis and analysis.user_id == user.id
        else None
    )
    if opinion is None:
        raise HTTPException(404, "This photo was not judged yet.")
    if asset := await db.get(models.Asset, asset_id):
        opinion.worth = await photo_discard.opinion_on(db, asset, analysis)
    return opinion


@router.post("/search", response_model=schemas.AiAnswer)
async def search(
    body: schemas.AiQuestion,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiAnswer:
    """Finds photos by what they show and what the question means.

    The search goes on if the connection ends. Whoever asks the same again within a few
    minutes gets its answer.
    """
    if body.project_id:
        await ensure_project_access(db, project_id=body.project_id, user_id=user.id)
    enabled = (await photo_analysis.load_settings(db, user.id)).enabled
    try:
        found = await search_answers.find_photos(
            db,
            user.id,
            body.question,
            body.project_id,
            without=body.without,
            may_ask=enabled,
            source=body.source,
        )
    except photo_search.NotSwitchedOn as exc:
        raise HTTPException(409, str(exc)) from exc
    except assistants.NotReady as exc:
        headers = {}
        if resets_at := getattr(exc, "resets_at", None):
            left = resets_at - datetime.now(timezone.utc)
            headers["Retry-After"] = str(max(1, ceil(left.total_seconds())))
        raise HTTPException(503, str(exc), headers) from exc
    except (OSError, ValueError, asyncio.TimeoutError) as exc:
        raise HTTPException(502, "The search did not work. Please try again.") from exc
    return schemas.AiAnswer(
        photos=found.asset_ids,
        searched=found.searched,
        missed=found.missed,
        more=found.more,
        conditions=[
            schemas.AiCondition(id=condition.id, label=condition.label)
            for condition in found.conditions
        ],
        problem=found.problem,
    )


async def _search_state(db: AsyncSession, user: models.User) -> schemas.AiSearchState:
    settings = await search_settings.load(db, user.id)
    problem = await search_settings.load_problem(db, user.id)
    if settings.sealed_key and not settings.key:
        problem = "The stored key cannot be read any more. Please enter it again."
    prepared, described = await photo_vectors.count_prepared(db, user.id)
    installed = [assistants.installed(program) for program in assistants.PROGRAMS]
    signed_in = await asyncio.gather(
        *(assistants.signed_in(user.id, program) for program in assistants.PROGRAMS)
    )
    return schemas.AiSearchState(
        service=text_service.name(),
        key="own" if settings.sealed_key else "server" if settings.key else None,
        key_end=settings.key_end,
        problem=problem if settings.sealed_key or settings.key else None,
        prepare=settings.prepare,
        prepared=prepared,
        described=described,
        chooser=settings.chosen,
        programs=[
            schemas.AiProgram(
                id=program,
                name=assistants.name(program),
                installed=here,
                signed_in=ready,
                sign_in_command=(
                    assistants.sign_in_command(user.id, program) if here else None
                ),
            )
            for program, here, ready in zip(assistants.PROGRAMS, installed, signed_in)
        ],
        by_itself=settings.starts_by_itself,
        look=await picture_search.state(db, user.id),
        candidates=photo_search.CANDIDATES,
    )


@router.get("/search/settings", response_model=schemas.AiSearchState)
async def get_search_settings(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiSearchState:
    return await _search_state(db, user)


@router.patch("/search/settings", response_model=schemas.AiSearchState)
async def change_search_settings(
    body: schemas.AiSearchChange,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiSearchState:
    """Chooses who prepares and who answers a search by meaning."""
    settings = await search_settings.load(db, user.id)
    if body.chooser == "service" and not settings.key:
        raise HTTPException(409, f"Please enter a key for {text_service.name()} first.")
    if body.chooser in assistants.PROGRAMS and not await assistants.signed_in(
        user.id, body.chooser
    ):
        name = assistants.name(body.chooser)
        raise HTTPException(409, f"Please sign in to {name} first.")
    changes = body.model_dump(exclude_none=True)
    await search_settings.save(db, user.id, settings._replace(**changes))
    await db.commit()
    return await _search_state(db, user)


@router.put("/search/key", response_model=schemas.AiSearchState)
async def save_service_key(
    body: schemas.AiServiceKey,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiSearchState:
    """Tries an own key for the text service, and stores it encrypted if it works."""
    await _require_enabled(db, user)
    key = body.key.get_secret_value().strip()
    if not _SERVICE_KEY.fullmatch(key):
        raise HTTPException(422, "This is not a key. Copy the whole key, please.")
    # The answer takes a moment and needs no connection to the database.
    await db.commit()
    try:
        await text_service.embed(["A photo"], key, timeout=20)
    except text_service.KeyRefused as exc:
        raise HTTPException(409, str(exc)) from exc
    except text_service.Unavailable as exc:
        name = text_service.name()
        raise HTTPException(
            502, f"{name} cannot be reached at the moment. The key was not saved."
        ) from exc
    settings = await search_settings.load(db, user.id)
    await search_settings.save(db, user.id, search_settings.with_key(settings, key))
    await search_settings.note_problem(db, user.id, None)
    await db.commit()
    return await _search_state(db, user)


@router.delete("/search/key", response_model=schemas.AiSearchState)
async def delete_service_key(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiSearchState:
    settings = await search_settings.load(db, user.id)
    await search_settings.save(db, user.id, search_settings.without_key(settings))
    await search_settings.note_problem(db, user.id, None)
    await db.commit()
    return await _search_state(db, user)


@router.post("/notes", response_model=dict[UUID, schemas.AiNote])
async def list_notes(
    body: schemas.PhotoIds,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> dict[UUID, schemas.AiNote]:
    """In a few words what analyzed photos show, and how good they are.

    For the assistant in the chat, so it leaves out what the AI may not see.
    """
    may_go = await ai_consent.may_describe(db, user.id)
    analysis = models.PhotoAnalysis
    rows = await db.execute(
        select(analysis.asset_id, analysis.search_words, analysis.score).where(
            one_of(analysis.asset_id, body.asset_ids),
            analysis.user_id == user.id,
            analysis.description.is_not(None),
            analysis.asset_id.in_(select(models.Asset.id).where(*may_go)),
        )
    )
    return {
        id_: schemas.AiNote(words=(words or [])[:NOTE_WORDS], score=score)
        for id_, words, score in rows
    }


@router.get("/suggestions", response_model=dict[UUID, schemas.AiSuggestion])
async def list_suggestions(
    project_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> dict[UUID, dict]:
    """Suggested ratings, picks and rejects of the photos in a project."""
    await ensure_project_access(db, project_id=project_id, user_id=user.id)
    photos = select(models.ProjectAsset.asset_id).where(
        models.ProjectAsset.project_id == project_id
    )
    found = await photo_suggestions.load_suggestions(db, user.id, photos)
    if not found:
        return {}
    discards = set(
        await db.scalars(
            select(models.Asset.id).where(
                models.Asset.id.in_(photos),
                models.Asset.user_id == user.id,
                await photo_discard.suggested(db, user.id),
            )
        )
    )
    return {
        id_: {**suggestion._asdict(), "discard": id_ in discards}
        for id_, suggestion in found.items()
    }


@router.post("/ratings:accept", response_model=schemas.AiRatingsAccepted)
async def accept_ratings(
    body: schemas.AiRatingsAccept,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiRatingsAccepted:
    """Takes over suggested ratings where the user has not rated."""
    if body.project_id:
        await ensure_project_access(db, project_id=body.project_id, user_id=user.id)
    done = await photo_suggestions.accept(db, user.id, body.asset_ids, body.project_id)
    await db.commit()
    write_later(done.changed)
    return schemas.AiRatingsAccepted(
        links=[state.link_id for _, state in done.changed],
        photos=len({asset.id for asset, _ in done.changed}),
        kept=done.kept,
        without_project=done.without_project,
    )


@router.post("/ratings:take-back", status_code=204)
async def take_back_ratings(
    body: schemas.AiRatingsTakeBack,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> None:
    changed = await photo_suggestions.take_back(db, user.id, body.links)
    await db.commit()
    write_later(changed)
