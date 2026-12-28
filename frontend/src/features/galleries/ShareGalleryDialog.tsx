import { useId, useState } from 'react'
import Field from '../../components/Field'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import SegmentedChoice from '../../components/SegmentedChoice'
import {
  addToGallery,
  createGallery,
  fetchGalleries,
  type Gallery,
  type GalleryOptions,
} from '../../shared/api/galleries'
import { fetchGalleryHost, GALLERY_HOST_KEY } from '../../shared/api/galleryHost'
import { useAuth } from '../auth/AuthContext'
import { GalleryState } from './GalleryState'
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
  const { user } = useAuth()
  const host = useQuery({ queryKey: GALLERY_HOST_KEY, queryFn: fetchGalleryHost })
  const connected = host.data?.connected ?? false
  const [place, setPlace] = useState<'host' | 'here' | null>(null)
  // Whoever has connected a gallery host wants to use it.
  const onHost = connected && place !== 'here'
  /** The gallery that gets the photos, or empty for a new one. */
  const [existing, setExisting] = useState('')
  const create = useMutation({
    mutationFn: async (before: Gallery | undefined) => {
      if (before) {
        await addToGallery(before.id, photoIds)
        return { ...before, status: 'rendering' as const }
      }
      return createGallery({
        ...options,
        on_host: onHost,
        title: options.title.trim(),
        project_id: projectId,
        photo_ids: photoIds,
      })
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['galleries'] }),
  })
  const created = create.data
  const list = useQuery({
    queryKey: ['galleries'],
    queryFn: fetchGalleries,
    refetchInterval: ({ state }) => {
      const now = created && state.data?.find(({ id }) => id === created.id)
      return now && (now.status === 'rendering' || (now.link && !now.published)) ? POLL_MS : false
    },
  })
  const gallery = created && (list.data?.find(({ id }) => id === created.id) ?? created)
  const count = countPhotos(photoIds.length)

  if (gallery) {
    return createPortal(
      <ModalShell title={t('Gallery shared')} subtitle={gallery.title} onClose={onClose} done>
        <div className="space-y-4">
          <GalleryLink gallery={gallery} />
          <LinkReach onHost={gallery.on_host} />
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
          ) : (
            <GalleryState gallery={gallery} />
          )}
          <Link to={`/galleries/${gallery.id}`} onClick={onClose} className="btn btn--secondary">
            {t('Open the gallery')}
          </Link>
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
      primaryLabel={
        existing
          ? create.isPending
            ? t('Adding…')
            : t('Add to the gallery')
          : create.isPending
            ? t('Creating…')
            : t('Create link')
      }
      primaryDisabled={
        create.isPending ||
        tooMany ||
        !photoIds.length ||
        (!existing && !options.title.trim()) ||
        // Until then, it is not known where the gallery can be.
        host.isPending
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          create.mutate(list.data?.find(({ id }) => id === existing))
        }}
        className="space-y-4"
      >
        <p className="text-body">
          {t(
            'Everybody with the link can see these photos, without an account. They see copies with your edits, 2048 pixels wide or high, without place and camera data. Your originals and all other photos stay private.'
          )}
        </p>
        <LeftOutNote number={leftOut} />
        {list.data?.length ? (
          <Field label={t('Gallery')}>
            {(field) => (
              <select
                value={existing}
                onChange={({ target }) => setExisting(target.value)}
                {...field}
              >
                <option value="">{t('New gallery')}</option>
                {list.data.map(({ id, title: name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
        {existing ? (
          <p className="field-hint">
            {t('Visitors see the photos with the link they have already.')}
          </p>
        ) : (
          <>
            {connected ? (
              <SegmentedChoice
                label={t('Where visitors find it')}
                labelled
                name="gallery-place"
                value={onHost ? 'host' : 'here'}
                onChange={setPlace}
                options={[
                  { value: 'host', label: t('On the internet') },
                  { value: 'here', label: t('On this server') },
                ]}
              />
            ) : user?.is_owner && host.data ? (
              <p className="message">
                {t(
                  'For clients without access to your network, connect Arciva with Fly.io first: under Settings, Sharing.'
                )}
              </p>
            ) : null}
            <GalleryFields
              options={options}
              onHost={onHost}
              photoIds={tooMany ? undefined : photoIds}
              onChange={setOptions}
            />
          </>
        )}
        {tooMany ? (
          <p role="alert" className="message message--danger">
            {t('A gallery can have up to {MAX_PHOTOS} photos. Select fewer.', { MAX_PHOTOS })}
          </p>
        ) : null}
        {create.error ? (
          <p role="alert" className="message message--danger">
            {create.error.message}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
