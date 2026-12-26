import { useCallback, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import ModalShell from '../components/modals/ModalShell'
import NoticeBar from '../components/NoticeBar'
import PageTitle from '../components/PageTitle'
import { formatDay, GalleryFields } from '../features/galleries/GalleryFields'
import { GallerySelectionDialog } from '../features/galleries/GallerySelectionDialog'
import { GalleryLink, LinkReach } from '../features/galleries/GalleryLink'
import {
  changeGallery,
  deleteGallery,
  fetchGalleries,
  type Gallery,
  type GalleryOptions,
} from '../shared/api/galleries'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import LinkIcon from '../shared/icons/LinkIcon'
import { rich, count, t } from '../shared/i18n'
import { countPhotos } from '../shared/countPhotos'

const ended = ({ expires_at }: Gallery) =>
  expires_at !== null && new Date(expires_at).getTime() <= Date.now()

function describe(gallery: Gallery): string {
  const photos = countPhotos(gallery.total)
  const end = !gallery.expires_at
    ? t('no end')
    : ended(gallery)
      ? t('ended on {day}', { day: formatDay(gallery.expires_at) })
      : t('until {keptEnd}', { keptEnd: formatDay(gallery.expires_at) })
  const views = !gallery.views
    ? t('not opened yet')
    : count(gallery.views, 'opened once', 'opened {n} times')
  return [
    photos,
    end,
    gallery.has_password ? t('with password') : null,
    gallery.downloads ? t('with downloads') : null,
    views,
    gallery.selection && !gallery.selection_sent_at
      ? t('{chosen} selected so far', { chosen: gallery.chosen })
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** All galleries that the user has shared by link. */
export default function Galleries() {
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [changing, setChanging] = useState<Gallery | null>(null)
  const [selection, setSelection] = useState<Gallery | null>(null)
  const [deleting, setDeleting] = useState<Gallery | null>(null)
  const [notice, setNotice] = useState<{ message: string } | null>(null)
  const closeNotice = useCallback(() => setNotice(null), [])
  const query = useQuery({
    queryKey: ['galleries'],
    queryFn: fetchGalleries,
    refetchInterval: ({ state }) =>
      state.data?.some(({ status }) => status === 'rendering') ? 1500 : false,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['galleries'] })
  const remove = useMutation({
    mutationFn: ({ id }: Gallery) => deleteGallery(id),
    onSuccess: () => {
      setNotice({ message: t('Gallery deleted. Its link does not work any more.') })
      setDeleting(null)
    },
    onSettled: refresh,
  })

  const actions = (gallery: Gallery) => (
    <>
      {/* Also a selection without photos is news, and can have a message. */}
      {gallery.selection || gallery.chosen || gallery.selection_sent_at ? (
        <button
          type="button"
          onClick={() => setSelection(gallery)}
          aria-label={t('Selection of {title}', { title: gallery.title })}
          className="btn btn--secondary"
        >
          {t('Selection')}
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => setChanging(gallery)}
        aria-label={t('Change {title}', { title: gallery.title })}
        className="btn btn--secondary"
      >
        {t('Change')}
      </button>
      <button
        type="button"
        onClick={() => setDeleting(gallery)}
        aria-label={t('Delete {title}', { title: gallery.title })}
        className="btn btn--danger-plain"
      >
        {t('Delete')}
      </button>
    </>
  )

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Shared galleries')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page page--reading flex min-h-full flex-col gap-3">
          <PageTitle>{t('Shared galleries')}</PageTitle>
          {query.error ? (
            <div className="p-6 text-center text-sm">
              <p role="alert">
                {t('Could not load the galleries. {message}', { message: query.error.message })}
              </p>
              <button
                type="button"
                onClick={() => query.refetch()}
                className="btn btn--secondary mt-2"
              >
                {t('Try again')}
              </button>
            </div>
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
              <LinkReach />
              <ul className="space-y-3">
                {query.data.map((gallery) => (
                  <li
                    key={gallery.id}
                    className="space-y-3 rounded-card border border-border bg-surface p-4"
                  >
                    <div>
                      <h2 className="break-words font-semibold">
                        {gallery.title}
                        {gallery.selection_new ? (
                          <span className="badge badge--news ml-2 align-middle">
                            {t('New selection')}
                          </span>
                        ) : null}
                      </h2>
                      <p className="field-hint">{describe(gallery)}</p>
                    </div>
                    {gallery.status === 'rendering' ? (
                      <p role="status" className="field-hint">
                        {t('{finished} of {total} photos are ready.', {
                          finished: gallery.finished,
                          total: gallery.total,
                        })}
                      </p>
                    ) : gallery.status === 'failed' ? (
                      <p className="message message--danger">
                        {t(
                          'Only {finished} of {total} photos could be prepared. Delete the gallery, and create it again.',
                          { finished: gallery.finished, total: gallery.total }
                        )}
                      </p>
                    ) : null}
                    {gallery.selection_sent_at ? (
                      <p className="message message--success">
                        {count(
                          gallery.chosen,
                          '{n} photo selected. The selection was sent on {value}.',
                          '{n} photos selected. The selection was sent on {value}.',
                          { value: formatDay(gallery.selection_sent_at) }
                        )}
                      </p>
                    ) : null}
                    {ended(gallery) ? (
                      <>
                        <p className="message message--warning">
                          {rich(
                            'The link does not work any more. Choose <0>Change</0> to open it again.',
                            [<strong />]
                          )}
                        </p>
                        <div className="flex flex-wrap gap-2">{actions(gallery)}</div>
                      </>
                    ) : (
                      <GalleryLink gallery={gallery}>{actions(gallery)}</GalleryLink>
                    )}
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
        <ChangeDialog
          gallery={changing}
          onClose={() => setChanging(null)}
          onChanged={() => {
            setChanging(null)
            void refresh()
          }}
        />
      ) : null}
      {deleting
        ? createPortal(
            <ModalShell
              title={t('Delete gallery')}
              subtitle={deleting.title}
              onClose={() => setDeleting(null)}
              closeDisabled={remove.isPending}
              onPrimary={() => remove.mutate(deleting)}
              danger
              primaryLabel={remove.isPending ? t('Deleting…') : t('Delete gallery')}
              primaryDisabled={remove.isPending}
            >
              <p className="text-body">
                {t(
                  'The link stops working at once and cannot be brought back. Your photos stay in the library.'
                )}
              </p>
              {remove.error ? (
                <p role="alert" className="field-error">
                  {remove.error.message}
                </p>
              ) : null}
            </ModalShell>,
            document.body
          )
        : null}
      {notice ? <NoticeBar notice={notice} onClose={closeNotice} /> : null}
    </div>
  )
}

function ChangeDialog({
  gallery,
  onClose,
  onChanged,
}: {
  gallery: Gallery
  onClose: () => void
  onChanged: () => void
}) {
  const formId = useId()
  const [options, setOptions] = useState<GalleryOptions>({
    title: gallery.title,
    downloads: gallery.downloads,
    expires_at: gallery.expires_at,
    selection: gallery.selection,
    selection_limit: gallery.selection_limit,
  })
  const change = useMutation({
    mutationFn: () => changeGallery(gallery.id, { ...options, title: options.title.trim() }),
    onSuccess: onChanged,
  })
  return createPortal(
    <ModalShell
      title={t('Change gallery')}
      onClose={onClose}
      formId={formId}
      primaryLabel={change.isPending ? t('Saving…') : t('Save')}
      primaryDisabled={change.isPending || !options.title.trim()}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          change.mutate()
        }}
        className="space-y-3"
      >
        <GalleryFields
          options={options}
          keptEnd={gallery.expires_at}
          hasPassword={gallery.has_password}
          onChange={setOptions}
        />
        {change.error ? (
          <p role="alert" className="field-error">
            {change.error.message}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
