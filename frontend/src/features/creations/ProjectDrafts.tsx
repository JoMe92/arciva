import { useQuery } from '@tanstack/react-query'
import List, { ListRow } from '../../components/List'
import LoadFailed from '../../components/LoadFailed'
import Loading from '../../components/Loading'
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
        <LoadFailed onRetry={() => refetch()}>
          {t('Could not load the drafts. {message}', { message: error.message })}
        </LoadFailed>
      ) : !drafts ? (
        <Loading>{t('Loading the drafts…')}</Loading>
      ) : (
        <List
          label={t('Collages, books and films')}
          empty={t(
            'Pages with several photos and text, photo books and films of this project appear here.'
          )}
        >
          {drafts.map((draft) => (
            <ListRow
              key={draft.id}
              to={`/creations/${draft.id}`}
              title={draft.title}
              detail={[
                KINDS[draft.kind],
                draft.page_count > 1 ? countPages(draft.page_count) : null,
                countPhotos(draft.photo_count),
              ]
                .filter(Boolean)
                .join(' · ')}
              media={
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
              }
            />
          ))}
        </List>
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
