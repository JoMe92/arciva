import { useCallback, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import NoticeBar from '../components/NoticeBar'
import PageTitle from '../components/PageTitle'
import { ChangeGalleryDialog } from '../features/galleries/ChangeGalleryDialog'
import { DeleteGalleryDialog } from '../features/galleries/DeleteGalleryDialog'
import { formatDay } from '../features/galleries/GalleryFields'
import { GallerySelectionDialog } from '../features/galleries/GallerySelectionDialog'
import { GalleryActions } from '../features/galleries/GalleryActions'
import { placeName, serverHost, serverReach } from '../features/galleries/reach'
import { SharedGalleryDialog } from '../features/galleries/SharedGalleryDialog'
import { GalleryState, hasEnded } from '../features/galleries/GalleryState'
import { fetchFreshGalleries, galleryPhotoUrl, type Gallery } from '../shared/api/galleries'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import LinkIcon from '../shared/icons/LinkIcon'
import { count, t } from '../shared/i18n'
import { countPhotos } from '../shared/countPhotos'
import LoadFailed from '../components/LoadFailed'

function describe(gallery: Gallery): string {
  const photos = countPhotos(gallery.total)
  const end = !gallery.expires_at
    ? t('no end')
    : hasEnded(gallery)
      ? t('ended on {day}', { day: formatDay(gallery.expires_at) })
      : t('until {keptEnd}', { keptEnd: formatDay(gallery.expires_at) })
  const views = !gallery.views
    ? t('not opened yet')
    : count(gallery.views, 'opened once', 'opened {n} times')
  return [
    photos,
    placeName(gallery),
    end,
    gallery.has_password ? t('with password') : null,
    gallery.downloads ? t('with downloads') : null,
    views,
    gallery.selection && (!gallery.selection_sent_at || gallery.still_choosing)
      ? t('{chosen} selected so far', { chosen: gallery.chosen })
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The first photos, so that a gallery is found by looking. The title is the same link. */
const Strip = ({ gallery }: { gallery: Gallery }) =>
  gallery.first_photos?.length ? (
    <Link
      to={`/galleries/${gallery.id}`}
      tabIndex={-1}
      aria-hidden="true"
      className="flex h-16 gap-1 overflow-hidden rounded-item"
    >
      {gallery.first_photos.map((photo) => (
        <img
          key={photo.number}
          src={galleryPhotoUrl(gallery.id, photo, 'thumb')}
          alt=""
          loading="lazy"
          decoding="async"
          // A photo that went to the trash is no longer in the gallery.
          onError={({ currentTarget }) => currentTarget.classList.add('hidden')}
          className="h-full w-auto"
        />
      ))}
    </Link>
  ) : null

/** All galleries that the user has shared by link. */
export default function Galleries() {
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [changing, setChanging] = useState<Gallery | null>(null)
  const [selection, setSelection] = useState<Gallery | null>(null)
  const [publishing, setPublishing] = useState<Gallery | null>(null)
  const [deleting, setDeleting] = useState<Gallery | null>(null)
  const [notice, setNotice] = useState<{ message: string } | null>(null)
  const closeNotice = useCallback(() => setNotice(null), [])
  const query = useQuery({
    queryKey: ['galleries'],
    queryFn: fetchFreshGalleries,
    refetchInterval: ({ state }) =>
      state.data?.some(
        (gallery) =>
          gallery.status === 'rendering' ||
          (gallery.link && !gallery.published && !hasEnded(gallery))
      )
        ? 1500
        : state.data?.some(({ on_host }) => on_host)
          ? 5_000
          : false,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['galleries'] })

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Shared galleries')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page page--reading flex min-h-full flex-col gap-3">
          <PageTitle>{t('Shared galleries')}</PageTitle>
          {query.error ? (
            <LoadFailed onRetry={() => query.refetch()}>
              {t('Could not load the galleries. {message}', { message: query.error.message })}
            </LoadFailed>
          ) : !query.data ? (
            <Loading>{t('Loading the galleries…')}</Loading>
          ) : !query.data.length ? (
            <div className="m-auto">
              <EmptyState
                icon={<LinkIcon />}
                title={t('No shared galleries')}
                action={{ label: t('To the library'), onSelect: () => navigate('/library') }}
              >
                {t(
                  'Select photos in the library or in a project, and choose “Share gallery” to show them to others by link.'
                )}
              </EmptyState>
            </div>
          ) : (
            <>
              {!query.data.some(({ on_host }) => !on_host) ? null : serverReach() === 'computer' ? (
                <p className="message message--warning">
                  {t(
                    'Clients cannot open galleries that are only on this computer. Put them on the internet first.'
                  )}
                </p>
              ) : (
                <p className="field-hint">
                  {t(
                    'Links of galleries that are not on the internet only work where {host} can be reached.',
                    { host: serverHost() }
                  )}
                </p>
              )}
              <ul className="space-y-3">
                {query.data.map((gallery) => (
                  <li
                    key={gallery.id}
                    className="space-y-3 rounded-card border border-border bg-surface p-4"
                  >
                    <div>
                      <h2 className="break-words font-semibold">
                        <Link to={`/galleries/${gallery.id}`} className="hover:underline">
                          {gallery.title}
                        </Link>
                        {gallery.selection_new ? (
                          <span className="badge badge--news ml-2 align-middle">
                            {gallery.on_host ? t('New feedback') : t('New selection')}
                          </span>
                        ) : null}
                      </h2>
                      <p className="field-hint">{describe(gallery)}</p>
                    </div>
                    <Strip gallery={gallery} />
                    <GalleryState gallery={gallery} />
                    {gallery.selection_sent_at && gallery.still_choosing ? (
                      <p className="message">
                        {count(
                          gallery.still_choosing,
                          'A selection was sent on {value}. {n} visitor is still choosing.',
                          'A selection was sent on {value}. {n} visitors are still choosing.',
                          { value: formatDay(gallery.selection_sent_at) }
                        )}
                      </p>
                    ) : gallery.selection_sent_at ? (
                      <p className="message message--success">
                        {count(
                          gallery.chosen,
                          '{n} photo selected. The selection was sent on {value}.',
                          '{n} photos selected. The selection was sent on {value}.',
                          { value: formatDay(gallery.selection_sent_at) }
                        )}
                      </p>
                    ) : null}
                    <GalleryActions
                      gallery={gallery}
                      onPublish={() => setPublishing(gallery)}
                      onChange={() => setChanging(gallery)}
                      onDelete={() => setDeleting(gallery)}
                    >
                      {/* Also a selection without photos is news, and can have a message. */}
                      {!gallery.on_host &&
                      (gallery.selection || gallery.chosen || gallery.selection_sent_at) ? (
                        <button
                          type="button"
                          onClick={() => setSelection(gallery)}
                          aria-label={t('Selection of {title}', { title: gallery.title })}
                          className="btn btn--secondary"
                        >
                          {t('Selection')}
                        </button>
                      ) : null}
                    </GalleryActions>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
      {selection ? (
        <GallerySelectionDialog
          gallery={selection}
          onClose={() => {
            setSelection(null)
            void refresh()
          }}
        />
      ) : null}
      {changing ? (
        <ChangeGalleryDialog
          gallery={changing}
          onClose={() => setChanging(null)}
          onChanged={() => {
            setChanging(null)
            void refresh()
          }}
        />
      ) : null}
      {publishing ? (
        <SharedGalleryDialog publish gallery={publishing} onClose={() => setPublishing(null)} />
      ) : null}
      {deleting ? (
        <DeleteGalleryDialog
          gallery={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setNotice({ message: t('Gallery deleted. Its link does not work any more.') })
            setDeleting(null)
            void refresh()
          }}
        />
      ) : null}
      {notice ? <NoticeBar notice={notice} onClose={closeNotice} /> : null}
    </div>
  )
}
