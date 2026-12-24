from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from math import ceil
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import (
    assistants,
    photo_analysis,
    photo_search,
    photo_suggestions,
    text_service,
)
from ..services.annotations import write_later
from ..utils.projects import ensure_project_access

#: The first words are those that matter most.
NOTE_WORDS = 7

router = APIRouter(prefix="/v1/ai", tags=["ai"])


async def _state(db: AsyncSession, user: models.User) -> schemas.AiState:
    settings = await photo_analysis.load_settings(db, user.id)
    counts = await photo_analysis.count_photos(db, user.id)
    installed = assistants.installed()
    # Asking takes a moment. While photos are analyzed, the worker notices a sign-out.
    known = settings.enabled and settings.problem is None
    return schemas.AiState(
        program=assistants.name(),
        company=assistants.company(),
        installed=installed,
        search_service=text_service.name() if text_service.configured() else None,
        signed_in=installed and (known or await assistants.signed_in(user.id)),
        sign_in_command=assistants.sign_in_command(user.id) if installed else None,
        enabled=settings.enabled,
        problem=settings.problem,
        resets_at=settings.resets_at,
        new=counts.get(None, 0),
        waiting=counts.get(models.AnalysisStatus.WAITING, 0),
        done=counts.get(models.AnalysisStatus.DONE, 0),
        failed=counts.get(models.AnalysisStatus.FAILED, 0),
        unexplained=await photo_analysis.count_unexplained(db, user.id),
    )


async def _require_enabled(db: AsyncSession, user: models.User) -> None:
    if not (await photo_analysis.load_settings(db, user.id)).enabled:
        raise HTTPException(409, "Please switch on the AI functions first.")


@router.get("", response_model=schemas.AiState)
async def get_state(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiState:
    return await _state(db, user)


@router.put("", response_model=schemas.AiState)
async def switch(
    body: schemas.AiSwitch,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiState:
    """Switches the AI functions on or off."""
    if body.enabled and not await assistants.signed_in(user.id):
        raise HTTPException(409, f"Please sign in to {assistants.name()} first.")
    await photo_analysis.save_settings(
        db, user.id, photo_analysis.AnalysisSettings(enabled=body.enabled)
    )
    if not body.enabled:
        await photo_analysis.forget_waiting(db, user.id)
    await db.commit()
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
    return opinion


@router.post("/search", response_model=schemas.AiAnswer)
async def search(
    body: schemas.AiQuestion,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AiAnswer:
    """Finds photos by what they show and what the question means."""
    await _require_enabled(db, user)
    if body.project_id:
        await ensure_project_access(db, project_id=body.project_id, user_id=user.id)
    try:
        found = await photo_search.find_photos(
            db, user.id, body.question, body.project_id
        )
    except assistants.NotReady as exc:
        headers = {}
        if resets_at := getattr(exc, "resets_at", None):
            left = resets_at - datetime.now(timezone.utc)
            headers["Retry-After"] = str(max(1, ceil(left.total_seconds())))
        raise HTTPException(503, str(exc), headers) from exc
    except (OSError, ValueError, asyncio.TimeoutError) as exc:
        raise HTTPException(502, "The search did not work. Please try again.") from exc
    return schemas.AiAnswer(photos=found.asset_ids, searched=found.searched)


@router.post("/notes", response_model=dict[UUID, schemas.AiNote])
async def list_notes(
    body: schemas.PhotoIds,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> dict[UUID, schemas.AiNote]:
    """In a few words what analyzed photos show, and how good they are."""
    analysis = models.PhotoAnalysis
    rows = await db.execute(
        select(analysis.asset_id, analysis.search_words, analysis.score).where(
            analysis.asset_id.in_(body.asset_ids),
            analysis.user_id == user.id,
            analysis.description.is_not(None),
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
    """Suggested ratings and picks of the photos in a project."""
    await ensure_project_access(db, project_id=project_id, user_id=user.id)
    photos = select(models.ProjectAsset.asset_id).where(
        models.ProjectAsset.project_id == project_id
    )
    found = await photo_suggestions.load_suggestions(db, user.id, photos)
    return {id_: suggestion._asdict() for id_, suggestion in found.items()}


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
