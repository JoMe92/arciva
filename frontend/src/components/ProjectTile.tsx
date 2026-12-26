import type React from 'react'
import type { Project } from '../features/projects/types'
import { placeholderRatioForAspect } from '../features/projects/utils'
import { MoreIcon } from './OverflowMenu'
import { RawPlaceholder } from './RawPlaceholder'
import { count as countOf, t } from '../shared/i18n'
import { countPhotos } from '../shared/countPhotos'

/** A project on the start page and in the archive. All tiles have the same height. */
export default function ProjectTile({
  project,
  here,
  onOpen,
  onEdit,
  onContextMenu,
}: {
  project: Project
  /** So many of its photos have a picture on this phone. Undefined in a browser. */
  here?: number
  onOpen: (id: string) => void
  onEdit: (project: Project) => void
  onContextMenu?: (project: Project, event: React.MouseEvent) => void
}) {
  const cover = project.previewImages?.[0]?.url ?? project.image
  const count = project.assetCount ?? 0
  const client = project.client && project.client !== 'Unassigned' ? project.client : null
  return (
    <article
      onContextMenu={(event) => onContextMenu?.(project, event)}
      className="relative overflow-hidden rounded-2xl border border-[var(--border,#E1D3B9)] transition-colors hover:border-[var(--text-muted,#6B645B)] bg-[var(--surface,#FFFFFF)]"
    >
      <button
        type="button"
        onClick={() => onOpen(project.id)}
        aria-label={t('Open {title}', { title: project.title })}
        data-testid={`project-card-open-${project.id}`}
        className="block w-full rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus,#6B7C7A)]"
      >
        <span className="relative block aspect-[4/3] overflow-hidden bg-[var(--placeholder-bg-beige,#F3EBDD)]">
          {cover ? (
            <img
              src={cover}
              srcSet={project.previewImages?.[0]?.srcSet}
              // Browsers that know "auto" use the real width of the tile.
              sizes="auto, (min-width: 1024px) 300px, (min-width: 768px) 25vw, 50vw"
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <RawPlaceholder
              ratio={placeholderRatioForAspect('landscape')}
              className="absolute inset-0"
            />
          )}
        </span>
        <span className="block py-2.5 pl-3 pr-11">
          <span className="block truncate text-sm font-semibold">{project.title}</span>
          <span className="block truncate text-xs text-[var(--text-muted,#6B645B)]">
            {[
              countPhotos(count),
              here === undefined ? null : t('{n} on this phone', { n: here }),
              client,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => onEdit(project)}
        aria-label={t('Edit {title}', { title: project.title })}
        title={t('Project settings')}
        data-testid={`project-card-edit-${project.id}`}
        className="absolute bottom-1.5 right-0 inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]"
      >
        <MoreIcon className="h-5 w-5" aria-hidden="true" />
      </button>
    </article>
  )
}

export function ProjectTileSkeleton() {
  return (
    <div className="animate-pulse overflow-hidden rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
      <div className="aspect-[4/3] bg-[var(--placeholder-bg-beige,#F3EBDD)]" />
      <div className="space-y-2 px-3 py-3.5">
        <div className="h-3 w-2/3 rounded-full bg-[var(--placeholder-motif-bar,#4A463F)]/20" />
        <div className="h-2 w-1/3 rounded-full bg-[var(--placeholder-motif-bar,#4A463F)]/15" />
      </div>
    </div>
  )
}
