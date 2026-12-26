import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { createGallery, fetchGalleries, type GalleryOptions } from '../../shared/api/galleries'
import { GalleryFields, inDays, USUAL_DAYS } from './GalleryFields'
import { GalleryLink, LinkReach } from './GalleryLink'
import { LeftOutNote } from '../phone/PhoneNotes'
import { rich, t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'

/** As many as the server accepts. */
const MAX_PHOTOS = 500
const POLL_MS = 1500

/** Makes a gallery of photos, and gives the link to it. */
export function ShareGalleryDialog({
  photoIds,
  leftOut = 0,
  projectId,
  title,
  onClose,
}: {
  photoIds: string[]
  /** Photos that the server does not have yet. */
  leftOut?: number
  projectId: string | null
  title: string
  onClose: () => void
}) {
  const formId = useId()
  const queryClient = useQueryClient()
  const [options, setOptions] = useState<GalleryOptions>(() => ({
    title,
    downloads: false,
    expires_at: inDays(USUAL_DAYS),
    selection: false,
    selection_limit: null,
  }))
  const create = useMutation({
    mutationFn: () =>
      createGallery({
        ...options,
        title: options.title.trim(),
        project_id: projectId,
        photo_ids: photoIds,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['galleries'] }),
  })
  const created = create.data
  const list = useQuery({
    queryKey: ['galleries'],
    queryFn: fetchGalleries,
    enabled: Boolean(created),
    refetchInterval: ({ state }) =>
      state.data?.find(({ id }) => id === created?.id)?.status === 'rendering' ? POLL_MS : false,
  })
  const gallery = list.data?.find(({ id }) => id === created?.id) ?? created
  const count = countPhotos(photoIds.length)

  if (gallery) {
    return createPortal(
      <ModalShell
        title={t('Gallery shared')}
        subtitle={gallery.title}
        onClose={onClose}
        footerRight={
          <button type="button" onClick={onClose} className="btn btn--secondary">
            {t('Done')}
          </button>
        }
      >
        <div className="space-y-4">
          <GalleryLink gallery={gallery} main />
          <LinkReach />
          {gallery.status === 'rendering' ? (
            <div>
              <progress
                aria-label={t('Finished photos')}
                value={gallery.finished}
                max={gallery.total}
              />
              <p className="field-hint">
                {t('{finished} of {total} photos are ready. You can close this window.', {
                  finished: gallery.finished,
                  total: gallery.total,
                })}
              </p>
            </div>
          ) : gallery.status === 'failed' ? (
            <p role="alert" className="message message--danger">
              {t('Not all photos could be prepared. Delete the gallery, and create it again.')}
            </p>
          ) : null}
          <p className="field-hint">
            {rich('You find all galleries in the library, under <0>Shared galleries</0>.', [
              <strong />,
            ])}
          </p>
        </div>
      </ModalShell>,
      document.body
    )
  }

  const tooMany = photoIds.length > MAX_PHOTOS
  return createPortal(
    <ModalShell
      title={t('Share {count}', { count })}
      onClose={onClose}
      formId={formId}
      primaryLabel={create.isPending ? t('Creating…') : t('Create link')}
      primaryDisabled={create.isPending || tooMany || !photoIds.length || !options.title.trim()}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          create.mutate()
        }}
        className="space-y-4"
      >
        <p className="text-body">
          {t(
            'Everybody with the link can see these photos, without an account. They see copies with your edits, 2048 pixels wide or high, without place and camera data. Your originals and all other photos stay private.'
          )}
        </p>
        <LeftOutNote number={leftOut} />
        <GalleryFields options={options} onChange={setOptions} />
        {tooMany ? (
          <p role="alert" className="field-error">
            {t('A gallery can have up to {MAX_PHOTOS} photos. Select fewer.', { MAX_PHOTOS })}
          </p>
        ) : null}
        {create.error ? (
          <p role="alert" className="field-error">
            {create.error.message}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
