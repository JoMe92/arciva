import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import Loading from '../../components/Loading'
import { linkAssetsToProject, updateAssetInteractions } from '../../shared/api/assets'
import { requireBase } from '../../shared/api/base'
import { fetchSelection, reopenSelection, type Gallery } from '../../shared/api/galleries'
import { createProject } from '../../shared/api/projects'
import { countLabel } from '../hub/utils'
import { t } from '../../shared/i18n'
import LoadFailed from '../../components/LoadFailed'

/** As many as the server marks in one request. */
const MARKED_AT_ONCE = 200

/** What the visitors of a gallery have chosen, and what the owner makes of it. */
export function GallerySelectionDialog({
  gallery,
  onClose,
}: {
  gallery: Gallery
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [done, setDone] = useState<string | null>(null)
  const key = ['gallery-selection', gallery.id]
  const query = useQuery({ queryKey: key, queryFn: () => fetchSelection(gallery.id) })
  const selection = query.data
  const chosen = (selection?.photos ?? []).filter((photo) => photo.chosen)
  const assetIds = chosen.map((photo) => photo.asset_id)

  const pick = useMutation({
    mutationFn: async (projectId: string) => {
      for (let start = 0; start < assetIds.length; start += MARKED_AT_ONCE) {
        await updateAssetInteractions(projectId, {
          assetIds: assetIds.slice(start, start + MARKED_AT_ONCE),
          picked: true,
        })
      }
    },
    onSuccess: () => {
      setDone(t('{value} marked as picks in the project.', { value: countLabel(chosen.length) }))
      void queryClient.invalidateQueries()
    },
  })
  const collect = useMutation({
    mutationFn: async () => {
      const project = await createProject({
        title: t('{title}: selection', { title: gallery.title }),
      })
      await linkAssetsToProject(project.id, { assetIds, inheritLatest: true })
      return project
    },
    onSuccess: ({ title }) => {
      setDone(t('The project “{title}” has the selected photos.', { title }))
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
  const reopen = useMutation({
    mutationFn: () => reopenSelection(gallery.id),
    onSuccess: () => {
      setDone(t('Visitors can change their selection again.'))
      void queryClient.invalidateQueries({ queryKey: key })
    },
  })
  const busy = pick.isPending || collect.isPending || reopen.isPending
  const error = pick.error ?? collect.error ?? reopen.error

  return createPortal(
    <ModalShell
      title={t('Selection of the visitors')}
      subtitle={gallery.title}
      onClose={onClose}
      closeDisabled={busy}
      done
    >
      {!selection ? (
        query.error ? (
          <LoadFailed onRetry={() => query.refetch()}>{query.error.message}</LoadFailed>
        ) : (
          <Loading>{t('Loading the selection…')}</Loading>
        )
      ) : (
        <div className="space-y-4">
          <p className="text-body">
            {gallery.selection_limit
              ? selection.sent_at
                ? t(
                    '{value} selected of {selection_limit} expected. The visitors have sent their selection.',
                    { value: countLabel(chosen.length), selection_limit: gallery.selection_limit }
                  )
                : t(
                    '{value} selected of {selection_limit} expected. The visitors have not sent their selection yet, so it can still change.',
                    { value: countLabel(chosen.length), selection_limit: gallery.selection_limit }
                  )
              : selection.sent_at
                ? t('{value} selected. The visitors have sent their selection.', {
                    value: countLabel(chosen.length),
                  })
                : t(
                    '{value} selected. The visitors have not sent their selection yet, so it can still change.',
                    { value: countLabel(chosen.length) }
                  )}
          </p>
          {selection.message ? (
            <blockquote className="whitespace-pre-line break-words rounded-card border border-border p-3 text-body">
              {selection.message}
            </blockquote>
          ) : null}
          {chosen.length ? (
            <div className="flex flex-wrap gap-2">
              {selection.project_id ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => pick.mutate(selection.project_id!)}
                  className="btn btn--primary"
                >
                  {t('Mark as picks in the project')}
                </button>
              ) : null}
              <button
                type="button"
                disabled={busy}
                onClick={() => collect.mutate()}
                className="btn btn--secondary"
              >
                {t('Make a new project')}
              </button>
            </div>
          ) : null}
          {selection.sent_at && !gallery.on_host ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => reopen.mutate()}
              className="btn btn--secondary"
            >
              {t('Let visitors change it again')}
            </button>
          ) : null}
          {selection.photos.length ? (
            <ul aria-label={t('Selected photos and notes')} className="space-y-2">
              {selection.photos.map((photo) => (
                <li key={photo.number} className="flex items-start gap-3">
                  <img
                    src={requireBase(`/v1/assets/${photo.asset_id}/thumbs/256`)}
                    alt={t('Photo {number}', { number: photo.number })}
                    loading="lazy"
                    className="h-20 w-20 flex-shrink-0 rounded-lg bg-sand-100 object-cover"
                  />
                  <div className="min-w-0 text-body">
                    <p className="font-semibold">
                      {photo.chosen ? t('Selected') : t('Not selected')}
                    </p>
                    {photo.note ? (
                      <p className="whitespace-pre-line break-words">{photo.note}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      <p role="status" className="field-hint mt-3">
        {done}
      </p>
      {error ? (
        <p role="alert" className="field-error">
          {error.message}
        </p>
      ) : null}
    </ModalShell>,
    document.body
  )
}
