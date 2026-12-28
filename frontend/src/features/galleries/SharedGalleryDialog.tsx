import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Field from '../../components/Field'
import ModalShell from '../../components/modals/ModalShell'
import { fetchGalleries, publishGallery, type Gallery } from '../../shared/api/galleries'
import { count, rich, t } from '../../shared/i18n'
import GalleryHostSettings from './GalleryHostSettings'
import { GalleryLink, LinkReach } from './GalleryLink'
import { GalleryState } from './GalleryState'
import { onlyHere, useInternet } from './reach'
import { galleryKey } from './useGalleryWork'

const POLL_MS = 1500

/**
 * What can be done with a gallery that was just made, or put on the internet. With
 * `publish`, it begins with the latter.
 */
export function SharedGalleryDialog({
  gallery: given,
  publish = false,
  onClose,
}: {
  gallery: Gallery
  publish?: boolean
  onClose: () => void
}) {
  const [publishing, setPublishing] = useState(publish)
  /** As the server answered it. The list may be older. */
  const [moved, setMoved] = useState<Gallery | null>(null)
  const start = moved ?? given
  const { data } = useQuery({
    queryKey: ['galleries'],
    queryFn: fetchGalleries,
    refetchInterval: ({ state }) => {
      const now = state.data?.find(({ id }) => id === start.id)
      return now && (now.status === 'rendering' || (now.link && !now.published)) ? POLL_MS : false
    },
  })
  const listed = data?.find(({ id }) => id === start.id)
  const gallery = listed && (listed.on_host || !moved) ? listed : start

  if (publishing)
    return (
      <PublishGallery
        gallery={gallery}
        onClose={publish ? onClose : () => setPublishing(false)}
        onPublished={(next) => {
          setMoved(next)
          setPublishing(false)
        }}
      />
    )
  return createPortal(
    <ModalShell
      title={onlyHere(gallery) ? t('Gallery created') : t('Gallery shared')}
      subtitle={gallery.title}
      onClose={onClose}
      done
    >
      <div className="space-y-4">
        {moved ? (
          <p role="status" className="message message--success">
            {t('The gallery has a new link. The old one does not work any more.')}
          </p>
        ) : null}
        {onlyHere(gallery) ? <LinkReach gallery={gallery} /> : null}
        <GalleryLink
          gallery={gallery}
          filled
          onPublish={() => setPublishing(true)}
          onManage={onClose}
        />
        {onlyHere(gallery) ? null : <LinkReach gallery={gallery} />}
        <GalleryState gallery={gallery} />
        <p className="field-hint">
          {rich(
            'You can close this window. You find all galleries in the library, under <0>Shared galleries</0>.',
            [<strong />]
          )}
        </p>
      </div>
    </ModalShell>,
    document.body
  )
}

/** What visitors may do there with the options that the gallery has already. */
const abilitiesOf = (gallery: Gallery) =>
  [
    gallery.selection ? t('select photos') : null,
    gallery.stars ? t('give stars') : null,
    gallery.comments_allowed ? t('write comments and mark places') : null,
    gallery.downloads
      ? gallery.full_size
        ? t('download in full size')
        : t('download photos for screens')
      : null,
  ].filter(Boolean)

function PublishGallery({
  gallery,
  onClose,
  onPublished,
}: {
  gallery: Gallery
  onClose: () => void
  onPublished: (gallery: Gallery) => void
}) {
  const formId = useId()
  const queryClient = useQueryClient()
  const { host, connected, isOwner } = useInternet()
  const [password, setPassword] = useState('')
  const asksPassword = gallery.password_again ?? gallery.has_password
  const publish = useMutation({
    mutationFn: () => publishGallery(gallery.id, asksPassword ? password : undefined),
    onSuccess: (next) => {
      queryClient.setQueryData<Gallery[]>(['galleries'], (list) =>
        list?.map((entry) => (entry.id === next.id ? { ...entry, ...next } : entry))
      )
      void queryClient.invalidateQueries({ queryKey: ['galleries'] })
      void queryClient.invalidateQueries({ queryKey: galleryKey(next.id) })
      onPublished(next)
    },
  })
  const abilities = abilitiesOf(gallery)

  if (!connected)
    return createPortal(
      <ModalShell
        title={t('Put on the internet')}
        subtitle={gallery.title}
        onClose={onClose}
        footerRight={
          <button type="button" onClick={onClose} className="btn btn--secondary">
            {t('Cancel')}
          </button>
        }
      >
        {isOwner ? (
          // It says itself if the state cannot be loaded.
          <GalleryHostSettings />
        ) : host.isPending ? null : (
          <p className="message">
            {t(
              'Galleries on the internet are not set up. Only the owner of this server can do that.'
            )}
          </p>
        )}
      </ModalShell>,
      document.body
    )
  return createPortal(
    <ModalShell
      title={t('Put on the internet')}
      subtitle={gallery.title}
      onClose={onClose}
      closeDisabled={publish.isPending}
      formId={formId}
      primaryLabel={publish.isPending ? t('Putting on the internet…') : t('Put on the internet')}
      primaryDisabled={publish.isPending}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          publish.mutate()
        }}
        className="space-y-4 text-body"
      >
        <p>
          {t(
            'Arciva uploads copies of these photos to {address}. Title, photos and options stay as they are.',
            { address: host.data?.address ?? '' }
          )}
        </p>
        <p className="message message--warning">
          {t('The link changes. The old one stops working at once, so send the new one.')}
        </p>
        {gallery.selection || gallery.stars || gallery.comments_allowed || gallery.chosen ? (
          <p>
            {t(
              'What visitors have selected and written so far stays with you, but they do not see it any more. With the new link, they enter their name again and begin anew.'
            )}{' '}
            {gallery.still_choosing
              ? count(
                  gallery.still_choosing,
                  '{n} visitor is still choosing.',
                  '{n} visitors are still choosing.'
                )
              : null}
          </p>
        ) : null}
        {abilities.length ? (
          <div>
            <p>{t('Visitors can then:')}</p>
            <ul className="list-disc pl-5">
              {abilities.map((ability) => (
                <li key={ability}>{ability}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {asksPassword ? (
          <Field
            label={t('Password for visitors')}
            hint={t(
              'It was set with an earlier version of Arciva and cannot be taken along. Enter it again, or a new one.'
            )}
          >
            {(field) => (
              <input
                type="text"
                required
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                minLength={8}
                maxLength={200}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                {...field}
              />
            )}
          </Field>
        ) : null}
        {publish.error ? (
          <p role="alert" className="message message--danger">
            {publish.error.message}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
