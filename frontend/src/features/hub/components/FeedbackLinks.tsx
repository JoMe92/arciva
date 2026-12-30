import { useQueries } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchAssetFeedback, type FeedbackGallery } from '../../../shared/api/galleries'
import { t } from '../../../shared/i18n'
import { CommentIcon } from '../../../shared/icons/FeedbackIcons'
import { matchesReview, photoVersion, visitorLabel } from '../../galleries/ClientFeedbackFilters'
import type { HubFilterState } from '../types'

/** In a RAW/JPEG pair each file may have matched a different client or gallery. */
export default function FeedbackLinks({
  ids,
  criteria,
  galleries,
}: {
  ids: string[]
  criteria: NonNullable<HubFilterState['feedback']>
  galleries: FeedbackGallery[]
}) {
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['asset-feedback', id],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchAssetFeedback(id, signal),
    })),
  })
  const failed = results.find((result) => result.error)
  return (
    <div
      className="flex shrink-0 items-center gap-2 overflow-x-auto px-3 pt-2 empty:hidden"
      role="group"
      aria-label={t('Client feedback')}
    >
      {results.flatMap(({ data }) =>
        (data ?? []).flatMap(({ asset_id, reviews }) =>
          (reviews ?? [])
            .filter((row) => matchesReview(row, criteria))
            .map((row) => {
              const gallery = galleries.find(({ id }) => id === row.gallery)
              const name = gallery
                ? t('{gallery} · {person}', {
                    gallery: gallery.title,
                    person: visitorLabel(gallery, row.visitor),
                  })
                : t('Client feedback')
              const feedback = { ...criteria, gallery: row.gallery, visitor: row.visitor }
              const earlier = row.version != null && row.version !== row.current_version
              return (
                <Link
                  key={`${row.gallery}-${row.number}-${row.visitor}`}
                  to={`/galleries/${row.gallery}`}
                  state={{ photo: asset_id, feedback }}
                  className="btn btn--photo max-w-full shrink-0 border-on-photo/40"
                >
                  <CommentIcon className="h-4 w-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate">{name}</span>
                    {earlier ? (
                      <span className="block whitespace-normal text-footnote">
                        {photoVersion(row.version, row.current_version)}
                      </span>
                    ) : null}
                  </span>
                  {row.stars ? <span>{row.stars} ★</span> : null}
                </Link>
              )
            })
        )
      )}
      {failed ? (
        <button type="button" className="btn btn--photo" onClick={() => failed.refetch()}>
          {t('Load feedback again')}
        </button>
      ) : null}
    </div>
  )
}
