import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchCreations, type CreationSummary } from '../../shared/api/creations'
import { countPages, countPhotos } from '../../shared/countPhotos'
import { t } from '../../shared/i18n'
import PageView from './PageView'

/** What a draft becomes. The list of all drafts says the same. */
export const KINDS: Record<CreationSummary['kind'], string> = {
  collage: t('Collage'),
  post: t('Collage'),
  book: t('Photo book'),
  film: t('Film'),
}

export const draftsKey = (projectId: string) => ['creations', 'project', projectId]

/**
 * The collages, books and films that were started in a project, and the way to a new
 * one. So nobody has to leave the project to find them again.
 */
export default function ProjectDrafts({
  projectId,
  selectedCount,
  onNew,
}: {
  projectId: string
  /** The photos that a new draft would start with. */
  selectedCount: number
  onNew: () => void
}) {
  const { data, error, refetch } = useQuery({
    queryKey: draftsKey(projectId),
    queryFn: () => fetchCreations(projectId),
  })
  // An older server lists the drafts of all projects.
  const drafts = data?.filter(({ project_id }) => project_id === projectId)
  return (
    <div className="space-y-3">
      {error ? (
        <div role="alert" className="space-y-2 text-footnote">
          <p>{t('Could not load the drafts. {message}', { message: error.message })}</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="btn btn--secondary btn--compact"
          >
            {t('Try again')}
          </button>
        </div>
      ) : !drafts ? (
        <p role="status" className="text-footnote text-text-muted">
          {t('Loading the drafts…')}
        </p>
      ) : drafts.length ? (
        <ul className="-mx-2">
          {drafts.map((draft) => (
            <li key={draft.id}>
              <Link
                to={`/creations/${draft.id}`}
                className="flex min-h-control items-center gap-3 rounded-item px-2 py-1.5 hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
              >
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 flex-none items-center justify-center"
                  style={{ containerType: 'size' }}
                >
                  <span
                    className="block border border-border"
                    style={{
                      width: `min(100cqw, 100cqh * ${draft.size.width / draft.size.height})`,
                    }}
                  >
                    <PageView size={draft.size} page={draft.first_page} pictures={draft.thumbs} />
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-body font-semibold">{draft.title}</span>
                  <span className="block truncate text-caption text-text-muted">
                    {[
                      KINDS[draft.kind],
                      draft.page_count > 1 ? countPages(draft.page_count) : null,
                      countPhotos(draft.photo_count),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-footnote text-text-muted">
          {t(
            'Pages with several photos and text, photo books and films of this project appear here.'
          )}
        </p>
      )}
      <button type="button" onClick={onNew} className="btn btn--secondary w-full">
        {t('New…')}
      </button>
      <p className="text-caption text-text-muted">
        {selectedCount > 1
          ? t('Starts with the {photos} you selected.', { photos: countPhotos(selectedCount) })
          : t('Select the photos for it first, or start with an empty page.')}
      </p>
    </div>
  )
}
