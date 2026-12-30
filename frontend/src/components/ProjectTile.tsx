import type React from 'react'
import type { Project } from '../features/projects/types'
import { placeholderRatioForAspect } from '../features/projects/utils'
import CoverPicture from './CoverPicture'
import type { MenuItem } from './MenuEntries'
import { MoreIcon, OverflowMenu } from './OverflowMenu'
import PlaceSign, { placeText } from './PlaceSign'
import { RawPlaceholder } from './RawPlaceholder'
import { count as countOf, t } from '../shared/i18n'
import type { PhotoPlace } from '../shared/photoPlaces'
import { knownCountLabel } from '../shared/countPhotos'

/** A project on the start page and in the archive. All tiles have the same height. */
export default function ProjectTile({
  project,
  here,
  place,
  onOpen,
  menuItems,
  onContextMenu,
}: {
  project: Project
  /** So many of its photos have a picture on this phone. Undefined in a browser. */
  here?: number
  /** Without a connection: whether all of it opens from this phone, or nothing. */
  place?: PhotoPlace
  onOpen: (id: string) => void
  /** What the three dots offer, the same as a right-click. */
  menuItems: MenuItem[]
  onContextMenu?: (project: Project, event: React.MouseEvent) => void
}) {
  const cover = project.previewImages?.[0]?.url ?? project.image
  const count = project.assetCount ?? 0
  const client = project.client && project.client !== 'Unassigned' ? project.client : null
  return (
    <article
      onContextMenu={(event) => onContextMenu?.(project, event)}
      className="relative overflow-hidden rounded-card border border-[var(--border,#E1D3B9)] transition-colors hover:border-[var(--text-muted,#6B645B)] bg-[var(--surface,#FFFFFF)]"
    >
      <button
        type="button"
        onClick={() => onOpen(project.id)}
        aria-label={[t('Open {title}', { title: project.title }), placeText(place)]
          .filter(Boolean)
          .join(', ')}
        data-testid={`project-card-open-${project.id}`}
        className="block w-full rounded-card text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus,#6B7C7A)]"
      >
        <span className="relative block aspect-[4/3] overflow-hidden bg-[var(--placeholder-bg-beige,#F3EBDD)]">
          {cover ? (
            <CoverPicture
              src={cover}
              srcSet={project.previewImages?.[0]?.srcSet}
              // Browsers that know "auto" use the real width of the tile.
              sizes="auto, (min-width: 1024px) 300px, (min-width: 768px) 25vw, 50vw"
              className="h-full w-full"
            />
          ) : (
            <RawPlaceholder
              ratio={placeholderRatioForAspect('landscape')}
              className="absolute inset-0"
            />
          )}
          {place ? (
            <span className="badge badge--photo absolute left-1.5 top-1.5">
              <PlaceSign place={place} />
            </span>
          ) : null}
        </span>
        <span className="block py-2.5 pl-3 pr-11">
          <span className="block truncate text-sm font-semibold">{project.title}</span>
          <span
            // Cut off, a number of only some photos would look like that of all.
            className={`block text-xs text-[var(--text-muted,#6B645B)] ${project.serverMissing ? '' : 'truncate'}`}
          >
            {[
              knownCountLabel(count, project.serverMissing),
              here === undefined || project.serverMissing
                ? null
                : t('{n} on this phone', { n: here }),
              client,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
      </button>
      <div className="absolute bottom-1.5 right-0">
        <OverflowMenu
          label={t('Actions for {title}', { title: project.title })}
          items={menuItems}
          // Without a border: it would touch the one of the tile.
          trigger={{
            className: 'icon-button icon-button--plain',
            content: <MoreIcon className="h-5 w-5" aria-hidden="true" />,
          }}
        />
      </div>
    </article>
  )
}

export function ProjectTileSkeleton() {
  return (
    <div className="animate-pulse overflow-hidden rounded-card border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
      <div className="aspect-[4/3] bg-[var(--placeholder-bg-beige,#F3EBDD)]" />
      <div className="space-y-2 px-3 py-3.5">
        <div className="h-3 w-2/3 rounded-full bg-[var(--placeholder-motif-bar,#4A463F)]/20" />
        <div className="h-2 w-1/3 rounded-full bg-[var(--placeholder-motif-bar,#4A463F)]/15" />
      </div>
    </div>
  )
}
