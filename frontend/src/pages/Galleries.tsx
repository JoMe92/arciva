import { useCallback, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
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

const ended = ({ expires_at }: Gallery) =>
  expires_at !== null && new Date(expires_at).getTime() <= Date.now()

function describe(gallery: Gallery): string {
  const photos = `${gallery.total} photo${gallery.total === 1 ? '' : 's'}`
  const end = !gallery.expires_at
    ? 'no end'
    : `${ended(gallery) ? 'ended on' : 'until'} ${formatDay(gallery.expires_at)}`
  const views = !gallery.views
    ? 'not opened yet'
    : `opened ${gallery.views === 1 ? 'once' : `${gallery.views} times`}`
  return [
    photos,
    end,
    gallery.has_password ? 'with password' : null,
    gallery.downloads ? 'with downloads' : null,
    views,
    gallery.selection && !gallery.selection_sent_at ? `${gallery.chosen} chosen so far` : null,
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
      setNotice({ message: 'Gallery deleted. Its link does not work any more.' })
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
          aria-label={`Selection of ${gallery.title}`}
          className="btn btn--secondary"
        >
          Selection
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => setChanging(gallery)}
        aria-label={`Change ${gallery.title}`}
        className="btn btn--secondary"
      >
        Change
      </button>
      <button
        type="button"
        onClick={() => setDeleting(gallery)}
        aria-label={`Delete ${gallery.title}`}
        className="btn btn--danger-plain"
      >
        Delete
      </button>
    </>
  )

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title="Shared galleries" />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page page--reading flex min-h-full flex-col gap-3">
          <PageTitle>Shared galleries</PageTitle>
          {query.error ? (
            <div className="p-6 text-center text-sm">
              <p role="alert">Could not load the galleries. {query.error.message}</p>
              <button type="button" onClick={() => query.refetch()} className="btn btn--plain">
                Try again
              </button>
            </div>
          ) : !query.data ? (
            <p role="status" className="p-6 text-center text-sm">
              Loading the galleries…
            </p>
          ) : !query.data.length ? (
            <div className="m-auto">
              <EmptyState
                icon={<LinkIcon />}
                title="No shared galleries"
                action={{ label: 'To the library', onSelect: () => navigate('/library') }}
              >
                Select photos in the library or in a project, and choose “Share gallery” to show
                them to others by link.
              </EmptyState>
            </div>
          ) : (
            <>
              <LinkReach />
              <ul className="space-y-3">
                {query.data.map((gallery) => (
                  <li
                    key={gallery.id}
                    className="space-y-3 rounded-2xl border border-border bg-surface p-4"
                  >
                    <div>
                      <h2 className="break-words font-semibold">
                        {gallery.title}
                        {gallery.selection_new ? (
                          <span className="badge badge--news ml-2 align-middle">New selection</span>
                        ) : null}
                      </h2>
                      <p className="field-hint">{describe(gallery)}</p>
                    </div>
                    {gallery.status === 'rendering' ? (
                      <p role="status" className="field-hint">
                        {gallery.finished} of {gallery.total} photos are ready.
                      </p>
                    ) : gallery.status === 'failed' ? (
                      <p className="message message--danger">
                        Only {gallery.finished} of {gallery.total} photos could be prepared. Delete
                        the gallery, and create it again.
                      </p>
                    ) : null}
                    {gallery.selection_sent_at ? (
                      <p className="message message--success">
                        {gallery.chosen} photo{gallery.chosen === 1 ? '' : 's'} chosen. The
                        selection was sent on {formatDay(gallery.selection_sent_at)}.
                      </p>
                    ) : null}
                    {ended(gallery) ? (
                      <>
                        <p className="message message--warning">
                          The link does not work any more. Choose <strong>Change</strong> to open it
                          again.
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
              title="Delete gallery"
              subtitle={deleting.title}
              onClose={() => setDeleting(null)}
              closeDisabled={remove.isPending}
              onPrimary={() => remove.mutate(deleting)}
              primaryLabel={remove.isPending ? 'Deleting…' : 'Delete gallery'}
              primaryDisabled={remove.isPending}
            >
              <p className="text-body">
                The link stops working at once and cannot be brought back. Your photos stay in the
                library.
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
      title="Change gallery"
      onClose={onClose}
      formId={formId}
      primaryLabel={change.isPending ? 'Saving…' : 'Save'}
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
