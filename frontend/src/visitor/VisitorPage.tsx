import { useEffect, useState } from 'react'
import { SelectMark } from '../components/SelectMark'
import { CommentIcon, DownloadIcon, StarIcon } from '../shared/icons/FeedbackIcons'
import { count, rich, t } from '../shared/i18n'
import { LOCALE } from '../shared/language'
import { addressOf, ask, photoUrl, type Gallery, type Photo, type Refused } from './api'
import { NameDialog, SendDialog } from './Dialogs'
import { Comments, Composer } from './Talk'
import { useGallery, type Visit } from './useGallery'
import { Viewer } from './Viewer'

type Filter = 'all' | 'chosen' | 'comments'
const day = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long' })

/** What a client sees. It knows nothing about Arciva at home. */
export default function VisitorPage({ token }: { token: string }) {
  const visit = useGallery(token)
  const { gallery, failure } = visit
  const title = gallery?.title
  useEffect(() => {
    if (title) document.title = title
  }, [title])

  if (gallery) return <Open visit={visit} gallery={gallery} />
  if (failure?.status === 403) return <Entrance token={token} onEnter={visit.load} />
  return (
    <main className="app-screen flex flex-col items-center justify-center gap-2 bg-surface-subtle p-6 text-center text-text">
      {!failure ? (
        <p role="status">{t('Loading the photos…')}</p>
      ) : failure.status === 404 ? (
        <>
          <h1 className="text-title2">{t('This gallery is not available')}</h1>
          <p className="max-w-md text-body">
            {t('The link has ended, or part of it is missing. Ask the person who sent it to you.')}
          </p>
        </>
      ) : (
        <>
          <p role="alert">{failure.message}</p>
          <button type="button" onClick={() => void visit.load()} className="btn btn--secondary">
            {t('Try again')}
          </button>
        </>
      )}
    </main>
  )
}

function Entrance({ token, onEnter }: { token: string; onEnter: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const enter = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const password = String(new FormData(event.currentTarget).get('password'))
    setPending(true)
    setError(null)
    try {
      await ask(token, '/visit', 'POST', { password })
      await onEnter()
    } catch (reason) {
      const { status, message } = reason as Refused
      setError(status === 400 ? t('This is not the password of the gallery.') : message)
    } finally {
      setPending(false)
    }
  }
  return (
    <main className="app-screen flex flex-col items-center justify-center bg-surface-subtle p-4 text-text">
      <form
        onSubmit={enter}
        className="w-full max-w-sm space-y-4 rounded-dialog border border-border bg-surface p-6"
      >
        <h1 className="text-title2">{t('This gallery has a password')}</h1>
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
        <button type="submit" disabled={pending} className="btn btn--primary w-full">
          {t('Show the photos')}
        </button>
      </form>
    </main>
  )
}

function Open({ visit, gallery }: { visit: Visit; gallery: Gallery }) {
  const { token } = visit
  const [open, setOpen] = useState<{ number: number; among: number[] } | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [sending, setSending] = useState(false)
  const { photos, comments } = gallery
  const cover = photos.find((photo) => photo.number === gallery.cover)
  const talked = new Map<number, number>()
  for (const { number } of comments)
    if (number !== null) talked.set(number, (talked.get(number) ?? 0) + 1)
  const general = comments.filter((comment) => comment.number === null)
  const chosen = photos.filter((photo) => photo.chosen).length
  const lists: Record<Filter, Photo[]> = {
    all: photos,
    chosen: photos.filter((photo) => photo.chosen),
    comments: photos.filter((photo) => talked.has(photo.number)),
  }
  const shown = lists[filter]
  const filters: [Filter, string][] = [['all', t('All')]]
  if (gallery.selection) filters.push(['chosen', t('Chosen')])
  if (gallery.comments_allowed || talked.size) filters.push(['comments', t('With comments')])

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {cover ? (
          <img
            src={photoUrl(token, cover, 'preview')}
            alt=""
            className="h-[42dvh] w-full object-cover lg:h-[48dvh]"
          />
        ) : null}
        <header className={`safe-x ${cover ? '' : 'safe-top'}`}>
          <div className="mx-auto max-w-3xl px-4 pb-6 pt-8 text-center lg:pb-8 lg:pt-12">
            {gallery.sender ? (
              <p className="mb-2 text-body text-text-muted">{gallery.sender}</p>
            ) : null}
            <h1 className="break-words text-title">{gallery.title}</h1>
            <p className="field-hint mt-2">
              {[
                count(photos.length, '{n} photo', '{n} photos'),
                gallery.ends_at
                  ? t('available until {date}', { date: day.format(new Date(gallery.ends_at)) })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {gallery.text ? (
              <p className="mx-auto mt-4 max-w-xl whitespace-pre-wrap break-words text-body">
                {gallery.text}
              </p>
            ) : null}
            {gallery.downloads ? (
              <a href={`${addressOf(token)}/download`} download className="btn btn--secondary mt-5">
                <DownloadIcon className="h-4 w-4" />
                {t('Download all photos')}
              </a>
            ) : null}
          </div>
        </header>
        <main className="safe-x">
          {filters.length > 1 ? (
            <div
              role="group"
              aria-label={t('Which photos')}
              className="no-scrollbar flex gap-2 overflow-x-auto px-3 pb-4 *:flex-shrink-0 *:first:ml-auto *:last:mr-auto"
            >
              {filters.map(([value, name]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                  className={`btn btn--compact pointer-coarse:min-h-control ${filter === value ? 'btn--primary' : 'btn--secondary'}`}
                >
                  {name}
                  <span className="tabular-nums">{lists[value].length}</span>
                </button>
              ))}
            </div>
          ) : null}
          {shown.length ? (
            // Rows of equal height: each photo grows with its shape.
            <ul className="flex flex-wrap gap-1 px-1 pb-8 [--row:8rem] sm:[--row:13rem] lg:gap-2 lg:px-6 lg:[--row:17rem]">
              {shown.map((photo) => (
                <Tile
                  key={photo.number}
                  visit={visit}
                  gallery={gallery}
                  photo={photo}
                  comments={talked.get(photo.number) ?? 0}
                  onOpen={() =>
                    setOpen({ number: photo.number, among: shown.map(({ number }) => number) })
                  }
                />
              ))}
              {/* Keeps the last row from growing over the whole width. */}
              <li aria-hidden="true" className="h-0 grow-[8]" />
            </ul>
          ) : (
            <p className="px-4 pb-16 pt-8 text-center text-body text-text-muted">
              {filter === 'chosen'
                ? t('Nothing chosen yet. Tap the circle on a photo.')
                : t('No photo has a comment yet.')}
            </p>
          )}
          {gallery.comments_allowed || general.length ? (
            <section className="mx-auto max-w-xl space-y-4 px-4 pb-10">
              <h2 className="text-title2">{t('About the whole gallery')}</h2>
              <Comments comments={general} onTakeBack={visit.takeBack} />
              {gallery.comments_allowed ? (
                <Composer
                  label={t('Write to the photographer')}
                  onSend={(text) => visit.comment(null, text, null)}
                />
              ) : null}
            </section>
          ) : null}
        </main>
        <footer className="safe-x flex flex-wrap justify-center gap-x-4 border-t border-border px-4 py-4 text-caption text-text-muted">
          {[
            [gallery.imprint, t('Imprint')],
            [gallery.privacy, t('Privacy')],
          ].map(([address, name]) =>
            // The address comes from outside. Nothing but a website may be opened.
            address && /^https?:\/\//.test(address) ? (
              <a
                key={name}
                href={address}
                target="_blank"
                rel="noreferrer noopener"
                className="flex h-control items-center underline"
              >
                {name}
              </a>
            ) : null
          )}
          <span className="flex h-control items-center">{t('Shared with Arciva')}</span>
        </footer>
      </div>
      {visit.notice ? (
        <p role="alert" className="message message--danger mx-3 mb-2">
          {visit.notice}
        </p>
      ) : null}
      {gallery.selection ? (
        <div className="safe-x safe-bottom border-t border-border bg-surface">
          <div className="flex items-center gap-3 px-4 py-2 lg:px-6">
            <p role="status" className="min-w-0 flex-1 text-body">
              {gallery.me?.sent ? (
                t('Your selection was sent. Thank you.')
              ) : (
                <Chosen chosen={chosen} limit={gallery.selection_limit} />
              )}
            </p>
            {gallery.me?.sent ? null : (
              <button
                type="button"
                disabled={!chosen}
                onClick={() => setSending(true)}
                className="btn btn--primary"
              >
                {t('Send selection')}
              </button>
            )}
          </div>
        </div>
      ) : null}
      {open ? (
        <Viewer
          visit={visit}
          gallery={gallery}
          photos={photos.filter((photo) => open.among.includes(photo.number))}
          number={open.number}
          onOpen={(number) => setOpen({ ...open, number })}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {sending ? (
        <SendDialog visit={visit} chosen={chosen} onClose={() => setSending(false)} />
      ) : null}
      {visit.asksName ? <NameDialog visit={visit} sender={gallery.sender} /> : null}
    </div>
  )
}

function Chosen({ chosen, limit }: { chosen: number; limit?: number | null }) {
  const strong = [<strong className="tabular-nums" />]
  if (!limit) return rich('<0>{chosen}</0> chosen', strong, { chosen })
  if (chosen <= limit) return rich('<0>{chosen} of {limit}</0> chosen', strong, { chosen, limit })
  return rich('<0>{chosen} of {limit}</0> chosen, {value} more than agreed', strong, {
    chosen,
    limit,
    value: chosen - limit,
  })
}

function Tile({
  visit,
  gallery,
  photo,
  comments,
  onOpen,
}: {
  visit: Visit
  gallery: Gallery
  photo: Photo
  comments: number
  onOpen: () => void
}) {
  const { number, width, height, chosen, stars } = photo
  return (
    <li
      style={{
        flexGrow: width / height,
        flexBasis: `calc(var(--row) * ${width / height})`,
        aspectRatio: `${width} / ${height}`,
      }}
      className="relative max-h-[80dvh] min-w-0"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={t('Open photo {value}', { value: number })}
        className="block h-full w-full overflow-hidden rounded-tile bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <img
          src={photoUrl(visit.token, photo, 'thumb')}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </button>
      {chosen ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-tile border-3 border-primary"
        />
      ) : null}
      {gallery.selection ? (
        <button
          type="button"
          aria-pressed={chosen}
          aria-label={t('Choose photo {value}', { value: number })}
          disabled={!!gallery.me?.sent}
          onClick={() => void visit.mark(photo, { chosen: !chosen })}
          className="absolute right-0 top-0 flex h-control w-control items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-focus"
        >
          <SelectMark selected={chosen} />
        </button>
      ) : null}
      {stars || comments ? (
        <span className="pointer-events-none absolute bottom-1.5 left-1.5 flex gap-1">
          {stars ? (
            <span className="badge badge--photo">
              <StarIcon filled className="h-3 w-3" />
              <span className="sr-only">{count(stars, '{n} star', '{n} stars')}</span>
              <span aria-hidden="true">{stars}</span>
            </span>
          ) : null}
          {comments ? (
            <span className="badge badge--photo">
              <CommentIcon className="h-3 w-3" />
              <span className="sr-only">{count(comments, '{n} comment', '{n} comments')}</span>
              <span aria-hidden="true">{comments}</span>
            </span>
          ) : null}
        </span>
      ) : null}
    </li>
  )
}
