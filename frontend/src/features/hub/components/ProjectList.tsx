import React from 'react'
import { withBase } from '../../../shared/api/base'
import type { ImageHubProject } from '../../../shared/api/hub'
import { countLabel } from '../utils'
import { LOCALE } from '../../../shared/language'
import { t } from '../../../shared/i18n'

const DATE_FULL_FORMAT = new Intl.DateTimeFormat(LOCALE, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

type ProjectListProps = {
  projects: ImageHubProject[]
  isLoading: boolean
  error: Error | null
  onRetry: () => void
  activeProjectId: string | null
  onSelectProject: (id: string) => void
  hasMore: boolean
  onLoadMore: () => void
  isFetchingMore: boolean
}

export default function ProjectList({
  projects,
  isLoading,
  error,
  onRetry,
  activeProjectId,
  onSelectProject,
  hasMore,
  onLoadMore,
  isFetchingMore,
}: ProjectListProps) {
  if (isLoading) {
    return (
      <div className="p-4 text-xs text-[var(--text-muted,#6B645B)]">{t('Loading projects…')}</div>
    )
  }
  if (error) {
    return (
      <div role="alert" className="p-4 text-caption text-danger">
        <p>{t('Could not load the projects. {message}', { message: error.message })}</p>
        <button type="button" onClick={onRetry} className="btn btn--secondary mt-2">
          {t('Try again')}
        </button>
      </div>
    )
  }
  if (!projects.length) {
    return (
      <div className="p-4 text-xs text-[var(--text-muted,#6B645B)]">{t('No projects found.')}</div>
    )
  }
  return (
    <div className="flex h-full flex-col">
      <ul className="flex-1 divide-y divide-[var(--border,#E1D3B9)] overflow-y-auto">
        {projects.map((project) => {
          const active = project.project_id === activeProjectId
          return (
            <li key={project.project_id}>
              <button
                type="button"
                className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm ${active ? 'bg-[var(--sand-100,#F3EBDD)] font-semibold' : ''}`}
                onClick={() => onSelectProject(project.project_id)}
              >
                {project.cover_thumb ? (
                  <img
                    src={withBase(project.cover_thumb) ?? undefined}
                    alt=""
                    className="h-10 w-10 rounded object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="h-10 w-10 rounded bg-[var(--sand-200,#F0E5CF)]" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate">{project.name}</div>
                  <div className="text-xs text-[var(--text-muted,#6B645B)]">
                    {t('{value} • Updated {word}', {
                      value: countLabel(project.asset_count),
                      word: project.updated_at
                        ? DATE_FULL_FORMAT.format(new Date(project.updated_at))
                        : '—',
                    })}
                  </div>
                </div>
              </button>
            </li>
          )
        })}
      </ul>
      {hasMore && (
        <div className="border-t border-[var(--border,#E1D3B9)] p-3 text-center">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={isFetchingMore}
            className={`rounded border border-[var(--border,#E1D3B9)] px-3 py-1.5 text-xs ${isFetchingMore ? 'opacity-60' : ''}`}
          >
            {isFetchingMore ? t('Loading…') : t('Load more projects')}
          </button>
        </div>
      )}
    </div>
  )
}
