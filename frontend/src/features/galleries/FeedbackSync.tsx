import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  fetchFeedbackGalleries,
  syncGalleryFeedback,
  type FeedbackGallery,
} from '../../shared/api/galleries'
import { formatDateTime } from '../../shared/format'
import { t } from '../../shared/i18n'
import { canDo } from '../../shared/library'

/** Invalidate feedback-dependent views after the new snapshot has been committed. */
export function refreshFeedbackViews(client: QueryClient, throwOnError = false) {
  const keys = ['project-feedback', 'asset-feedback', 'galleries', 'gallery', 'gallery-selection']
  return client.invalidateQueries(
    {
      predicate: ({ queryKey: [key, , filters] }) =>
        keys.includes(String(key)) ||
        (key === 'imagehub-assets' &&
          !!filters &&
          typeof filters === 'object' &&
          'feedback' in filters),
    },
    { throwOnError }
  )
}

export function useFeedbackGalleries(projectId?: string, enabled = true) {
  const client = useQueryClient()
  const result = useQuery({
    queryKey: ['feedback-galleries', projectId],
    queryFn: ({ signal }) => fetchFeedbackGalleries(projectId, signal),
    enabled: enabled && canDo('galleries'),
    retry: false,
    refetchInterval: 15_000,
  })
  const previous = useRef<string | undefined>(undefined)
  const revision = result.data?.map((g) => g.id + '@' + g.feedback_revision).join(',')
  useEffect(() => {
    if (revision !== undefined && previous.current !== undefined && previous.current !== revision)
      void refreshFeedbackViews(client)
    previous.current = revision
  }, [client, revision])
  return result
}

export function FeedbackSync({
  galleries,
  galleryId,
}: {
  galleries: FeedbackGallery[]
  galleryId?: string
}) {
  const scope = galleryId ? galleries.filter((g) => g.id === galleryId) : galleries
  if (!scope.length) return null
  return <Check key={scope.map((g) => g.id).join(',')} scope={scope} />
}

function Check({ scope }: { scope: FeedbackGallery[] }) {
  const client = useQueryClient()
  const current = scope.length === 1 ? scope[0] : undefined
  const hosted = scope.filter((g) => g.on_host)
  const sync = useMutation({
    mutationFn: async () => {
      // The host serializes calls. A failure must not block other galleries.
      let firstError: unknown
      for (const gallery of hosted) {
        try {
          await syncGalleryFeedback(gallery.id)
        } catch (error) {
          firstError ??= error
        }
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: ['feedback-galleries'] }, { throwOnError: true }),
        refreshFeedbackViews(client, true),
      ])
      if (firstError) throw firstError
    },
  })
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn btn--secondary btn--compact"
          onClick={() => sync.mutate()}
          disabled={sync.isPending}
        >
          {sync.isPending ? t('Checking feedback…') : t('Refresh feedback')}
        </button>
        {current ? (
          <span className="field-hint">
            {t('Feedback version {version}', { version: current.feedback_revision })}
            {current.on_host
              ? ' · ' +
                (current.feedback_checked_at
                  ? t('Last checked {date}', { date: formatDateTime(current.feedback_checked_at) })
                  : t('Not checked yet'))
              : null}
          </span>
        ) : null}
      </div>
      {sync.isError ? (
        <p role="alert" className="field-error">
          {t('Feedback could not be updated. Showing the last known state.')} {sync.error.message}
        </p>
      ) : null}
      {sync.isSuccess ? (
        <p role="status" className="field-hint">
          {t('Feedback checked.')}
        </p>
      ) : null}
    </div>
  )
}
