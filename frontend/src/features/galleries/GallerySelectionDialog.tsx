import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { linkAssetsToProject, updateAssetInteractions } from '../../shared/api/assets'
import { requireBase } from '../../shared/api/base'
import { fetchSelection, reopenSelection, type Gallery } from '../../shared/api/galleries'
import { createProject } from '../../shared/api/projects'
import { countLabel } from '../hub/utils'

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
      setDone(`${countLabel(chosen.length)} marked as picks in the project.`)
      void queryClient.invalidateQueries()
    },
  })
  const collect = useMutation({
    mutationFn: async () => {
      const project = await createProject({ title: `${gallery.title}: selection` })
      await linkAssetsToProject(project.id, { assetIds, inheritLatest: true })
      return project
    },
    onSuccess: ({ title }) => {
      setDone(`The project “${title}” has the chosen photos.`)
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
  const reopen = useMutation({
    mutationFn: () => reopenSelection(gallery.id),
    onSuccess: () => {
      setDone('Visitors can change their selection again.')
      void queryClient.invalidateQueries({ queryKey: key })
    },
  })
  const busy = pick.isPending || collect.isPending || reopen.isPending
  const error = query.error ?? pick.error ?? collect.error ?? reopen.error

  return createPortal(
    <ModalShell
      title="Selection of the visitors"
      subtitle={gallery.title}
      onClose={onClose}
      closeDisabled={busy}
      footerRight={
        <button type="button" onClick={onClose} disabled={busy} className="btn btn--secondary">
          Close
        </button>
      }
    >
      {!selection ? (
        query.error ? null : (
          <p role="status">Loading the selection…</p>
        )
      ) : (
        <div className="space-y-4">
          <p className="text-body">
            {countLabel(chosen.length)} chosen
            {gallery.selection_limit ? ` of ${gallery.selection_limit} expected` : ''}.{' '}
            {selection.sent_at
              ? 'The visitors have sent their selection.'
              : 'The visitors have not sent their selection yet, so it can still change.'}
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
                  Mark as picks in the project
                </button>
              ) : null}
              <button
                type="button"
                disabled={busy}
                onClick={() => collect.mutate()}
                className="btn btn--secondary"
              >
                Make a new project
              </button>
            </div>
          ) : null}
          {selection.sent_at ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => reopen.mutate()}
              className="btn btn--secondary"
            >
              Let visitors change it again
            </button>
          ) : null}
          {selection.photos.length ? (
            <ul aria-label="Chosen photos and notes" className="space-y-2">
              {selection.photos.map((photo) => (
                <li key={photo.number} className="flex items-start gap-3">
                  <img
                    src={requireBase(`/v1/assets/${photo.asset_id}/thumbs/256`)}
                    alt={`Photo ${photo.number}`}
                    loading="lazy"
                    className="h-20 w-20 flex-shrink-0 rounded-lg bg-sand-100 object-cover"
                  />
                  <div className="min-w-0 text-body">
                    <p className="font-semibold">{photo.chosen ? 'Chosen' : 'Not chosen'}</p>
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
