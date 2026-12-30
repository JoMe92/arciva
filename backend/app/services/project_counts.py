"""Counts for project cards and for the open photo list."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import ColumnElement, Select, SQLColumnExpression, func, select

from .. import models
from . import unfinished_uploads


def project_count(
    user_id: UUID,
    project_id: UUID | SQLColumnExpression[UUID],
    *,
    include_abandoned: bool = False,
) -> ColumnElement[int]:
    """The open list keeps the places of missing files. Cards count arrivals only."""
    link, upload = models.ProjectAsset, models.Upload
    linked = select(func.count()).where(
        link.user_id == user_id, link.project_id == project_id
    )
    # Count from the covering index. Probe the links of the few exceptions
    # instead of checking the upload table once per photo.
    duplicates = select(upload.asset_id).where(upload.duplicate_id.is_not(None))
    hidden = duplicates
    if not include_abandoned:
        missing = unfinished_uploads.expired_uploads(user_id)
        if writers := list(unfinished_uploads.writers):
            missing = missing.where(models.Asset.id.not_in(writers))
        hidden = duplicates.union_all(missing)
    # IN subtracts a duplicate only once, even if its upload also timed out.
    return (
        linked.scalar_subquery()
        - linked.where(link.asset_id.in_(hidden)).scalar_subquery()
    )


def project_page(user_id: UUID, query: str | None, cursor: int, limit: int) -> Select:
    """Choose a page by each project's latest addition before counting its photos."""
    project, link = models.Project, models.ProjectAsset
    latest = (
        select(link.added_at)
        .where(link.project_id == project.id, link.user_id == user_id)
        .order_by(link.added_at.desc())
        .limit(1)
        .scalar_subquery()
        .label("last_linked")
    )
    projects = select(project.id, project.title, latest).where(
        project.user_id == user_id, latest.is_not(None)
    )
    if query:
        projects = projects.where(project.title.ilike(f"%{query}%"))
    # The id breaks ties when several imports finish in the same second.
    page = (
        projects.order_by(latest.desc(), project.id)
        .limit(limit + 1)
        .offset(cursor)
        .subquery()
    )
    # The extra project tells us if another page exists. It can contain
    # thousands of photos, so keep its count out of this response.
    return (
        select(
            page,
            project_count(user_id, page.c.id).label("asset_count"),
            (func.count().over() > limit).label("has_more"),
        )
        .order_by(page.c.last_linked.desc(), page.c.id)
        .limit(limit)
    )
