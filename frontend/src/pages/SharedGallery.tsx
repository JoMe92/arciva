import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import ZoomablePhoto from '../features/hub/components/ZoomablePhoto'
import { PhotoChoice, SelectionBar, useChoosing } from '../features/galleries/Choosing'
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from '../features/workspace/components/icons'
import {
  enterSharedGallery,
  fetchSharedGallery,
  sharedPhotoUrl,
  type SharedGallery as Shared,
  type SharedPhoto,
} from '../shared/api/galleries'
import { trapTab } from '../shared/trapTab'
import { count as countOf, t } from '../shared/i18n'

/** What visitors with a link see. It knows nothing about accounts. */
export default function SharedGallery({ token }: { token: string }) {
  const [open, setOpen] = useState<number | null>(null)
  const query = useQuery({
    queryKey: ['shared-gallery', token],
    queryFn: () => fetchSharedGallery(token),
    retry: (count, error) =>
      ![403, 404].includes((error as { status?: number }).status ?? 0) && count < 2,
    refetchInterval: ({ state }) => (state.data && !state.data.complete ? 3000 : false),
  })
  const { change, error } = useChoosing(token)
  const gallery = query.data
  const title = gallery?.title
  useEffect(() => {
    if (title) document.title = title
  }, [title])

  if (!gallery) {
    const status = (query.error as { status?: number } | null)?.status
    const gone = status === 404
    if (status === 403) return <Entrance token={token} onEnter={() => query.refetch()} />
    return (
      <main className="app-screen flex flex-col items-center justify-center gap-2 bg-surface-subtle p-6 text-center text-text">
        {!query.error ? (
          <p role="status">{t('Loading the photos…')}</p>
        ) : gone ? (
          <>
            <h1 className="text-lg font-semibold">{t('This gallery is not available')}</h1>
            <p className="text-body">
              {t(
                'The link has ended, or part of it is missing. Ask the person who sent it to you.'
              )}
            </p>
          </>
        ) : (
          <>
            <p role="alert">{t('Could not load the photos.')}</p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="btn btn--secondary"
            >
              {t('Try again')}
            </button>
          </>
        )}
      </main>
    )
  }

  const { photos } = gallery
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <header className="safe-top safe-x">
          <div className="px-4 pb-4 pt-6 lg:px-8 lg:pt-10">
            <h1 className="break-words text-2xl font-semibold">{gallery.title}</h1>
            <p className="field-hint">
              {gallery.complete
                ? countOf(photos.length, '{n} photo', '{n} photos')
                : countOf(
                    photos.length,
                    '{n} photo · more are being added',
                    '{n} photos · more are being added'
                  )}
            </p>
          </div>
        </header>
        <main className="safe-x safe-bottom">
          {/* Rows of equal height: each photo grows with its shape. */}
          <ul className="flex flex-wrap gap-1.5 px-1.5 pb-6 [--row:8rem] sm:[--row:13rem] lg:gap-2 lg:px-6 lg:[--row:17rem]">
            {photos.map((photo, index) => {
              const { number, width, height, chosen, note } = photo
              return (
                <li
                  key={number}
                  style={{
                    flexGrow: width / height,
                    flexBasis: `calc(var(--row) * ${width / height})`,
                    aspectRatio: `${width} / ${height}`,
                  }}
                  className="relative max-h-[80dvh] min-w-0"
                >
                  <button
                    type="button"
                    onClick={() => setOpen(index)}
                    aria-label={t('Open photo {value}', { value: index + 1 })}
                    className="block h-full w-full overflow-hidden rounded-md bg-sand-100"
                  >
                    <img
                      src={sharedPhotoUrl(token, number, 'thumb')}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  </button>
                  {gallery.selection ? (
                    <button
                      type="button"
                      aria-pressed={chosen}
                      aria-label={t('Choose photo {value}', { value: index + 1 })}
                      disabled={gallery.selection_sent}
                      onClick={() => void change(photo, { chosen: !chosen })}
                      className="absolute right-0 top-0 flex h-control w-control items-center justify-center"
                    >
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white shadow ${chosen ? 'bg-primary text-primary-contrast' : 'bg-black/30'}`}
                      >
                        {chosen ? <CheckIcon className="h-4 w-4" aria-hidden="true" /> : null}
                      </span>
                    </button>
                  ) : null}
                  {note ? (
                    <span className="pointer-events-none absolute bottom-1.5 left-1.5 max-w-[90%] truncate rounded-full bg-photo-control px-2 py-0.5 text-xs text-white">
                      {note}
                    </span>
                  ) : null}
                </li>
              )
            })}
            {/* Keeps the last row from growing over the whole width. */}
            <li aria-hidden="true" className="h-0 grow-[8]" />
          </ul>
        </main>
      </div>
      {gallery.selection ? <SelectionBar token={token} gallery={gallery} error={error} /> : null}
      {open !== null && photos.length ? (
        <Viewer
          token={token}
          gallery={gallery}
          index={Math.min(open, photos.length - 1)}
          onOpen={setOpen}
          onChoose={change}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  )
}

/** Asks for the password of the gallery. */
function Entrance({ token, onEnter }: { token: string; onEnter: () => Promise<unknown> }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const enter = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const password = String(new FormData(event.currentTarget).get('password'))
    setPending(true)
    setError(null)
    try {
      await enterSharedGallery(token, password)
      await onEnter()
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setPending(false)
    }
  }
  return (
    <main className="app-screen flex flex-col items-center justify-center bg-surface-subtle p-6 text-text">
      <form onSubmit={enter} className="w-full max-w-sm space-y-4">
        <h1 className="text-lg font-semibold">{t('This gallery has a password')}</h1>
        <label className="field-label">
          {t('Password')}
          <input
            type="password"
            name="password"
            autoComplete="off"
            required
            autoFocus
            aria-invalid={error ? true : undefined}
            className="field"
          />
          <span className="field-hint">
            {t('You got it from the person who sent you the link.')}
          </span>
        </label>
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
        <button type="submit" disabled={pending} className="btn btn--primary">
          {t('Show the photos')}
        </button>
      </form>
    </main>
  )
}

function Viewer({
  token,
  gallery,
  index,
  onOpen,
  onChoose,
  onClose,
}: {
  token: string
  gallery: Shared
  index: number
  onOpen: (index: number) => void
  onChoose: (photo: SharedPhoto, patch: Partial<Pick<SharedPhoto, 'chosen' | 'note'>>) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [photoOnly, setPhotoOnly] = useState(false)
  const { photos } = gallery
  const photo = photos[index]
  const step = (delta: 1 | -1) => {
    if (photos[index + delta]) onOpen(index + delta)
  }
  const neighbour = (delta: 1 | -1) => {
    const other = photos[index + delta]
    return other
      ? { id: String(other.number), src: sharedPhotoUrl(token, other.number, 'thumb') }
      : null
  }

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => before?.focus({ preventScroll: true })
  }, [])

  const latestOnClose = useRef(onClose)
  useEffect(() => {
    latestOnClose.current = onClose
  })
  useEffect(() => {
    // The back button of a phone closes the photo, not the gallery.
    window.history.pushState({ photo: true }, '')
    const handleBack = () => latestOnClose.current()
    window.addEventListener('popstate', handleBack)
    return () => window.removeEventListener('popstate', handleBack)
  }, [])
  const close = () => window.history.back()

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape') close()
    else if (event.key === 'ArrowRight') step(1)
    else if (event.key === 'ArrowLeft') step(-1)
    else return trapTab(event, dialogRef.current)
    event.preventDefault()
  }

  const bar = `transition-opacity ${photoOnly ? 'pointer-events-none opacity-0' : ''}`
  // `.icon-button` is not in a layer, so only an important utility can hide it.
  const arrow =
    'icon-button icon-button--photo absolute top-1/2 z-10 -translate-y-1/2 max-lg:hidden!'
  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Photo {value} of {length}', { value: index + 1, length: photos.length })}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-[70] bg-black text-white outline-none"
    >
      <ZoomablePhoto
        assetId={String(photo.number)}
        name={t('Photo {value}', { value: index + 1 })}
        placeholder={sharedPhotoUrl(token, photo.number, 'thumb')}
        // Without the size of an original, nothing more is asked from the server.
        preview={sharedPhotoUrl(token, photo.number, 'preview')}
        previous={neighbour(-1)}
        next={neighbour(1)}
        onSwipe={step}
        photoOnly={photoOnly}
        onPhotoOnlyChange={setPhotoOnly}
        controls={false}
      />
      <div className={`safe-top safe-x absolute inset-x-0 top-0 z-10 ${bar}`}>
        <div className="flex items-center gap-2 p-3">
          <button
            type="button"
            onClick={close}
            aria-label={t('Back to the gallery')}
            title={t('Back to the gallery')}
            className="icon-button icon-button--photo"
          >
            <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="rounded-full bg-photo-control px-3 py-1 text-xs tabular-nums">
            {t('{value} of {length}', { value: index + 1, length: photos.length })}
          </span>
          <span className="flex-1" />
          {gallery.downloads ? (
            <a
              href={sharedPhotoUrl(token, photo.number, 'download')}
              download
              className="btn btn--photo"
            >
              {t('Download')}
            </a>
          ) : null}
        </div>
      </div>
      {gallery.selection ? (
        <div className={`safe-bottom safe-x absolute inset-x-0 bottom-0 z-10 ${bar}`}>
          <div className="p-3">
            <PhotoChoice
              key={photo.number}
              photo={photo}
              locked={gallery.selection_sent}
              onChange={(patch) => onChoose(photo, patch)}
            />
          </div>
        </div>
      ) : null}
      {index > 0 ? (
        <button
          type="button"
          onClick={() => step(-1)}
          aria-label={t('Previous photo')}
          title={t('Previous photo (←)')}
          className={`${arrow} left-3`}
        >
          <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
      {index < photos.length - 1 ? (
        <button
          type="button"
          onClick={() => step(1)}
          aria-label={t('Next photo')}
          title={t('Next photo (→)')}
          className={`${arrow} right-3`}
        >
          <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
    </div>,
    document.body
  )
}
