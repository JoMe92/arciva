import { useEffect, useRef, useState } from 'react'
import Field from '../components/Field'
import Loading from '../components/Loading'
import { SelectMark } from '../components/SelectMark'
import ViewSegments from '../components/ViewSegments'
import { CommentIcon, StarIcon } from '../shared/icons/FeedbackIcons'
import { formatDate, formatNumber } from '../shared/format'
import { count, rich, t } from '../shared/i18n'
import {
  ask,
  canDownload,
  canSelect,
  photoUrl,
  type Gallery,
  type Photo,
  type Refused,
} from './api'
import { NameDialog, SendDialog } from './Dialogs'
import { DownloadLink, PhoneHint } from './Downloads'
import { Guide, purposeOf, rememberClosed, sendLabel, wasClosed } from './Guide'
import { SaveStatus } from './SaveStatus'
import { Comments, Composer, usePhotoDrafts } from './Talk'
import { useGallery, type Visit } from './useGallery'
import { Viewer } from './Viewer'
import LoadFailed from '../components/LoadFailed'

type Filter = 'all' | 'chosen' | 'comments'

/** What a client sees. It knows nothing about Arciva at home. */
export default function VisitorPage({ token }: { token: string }) {
  const visit = useGallery(token)
  const { gallery, failure } = visit
  const title = gallery?.title
  useEffect(() => {
    if (title) document.title = title
  }, [title])

  if (gallery) return <Open key={token} visit={visit} gallery={gallery} />
  if (failure?.status === 403) return <Entrance token={token} onEnter={visit.load} />
  return (
    <main className="app-screen flex flex-col items-center justify-center gap-2 bg-surface-subtle p-6 text-center text-text">
      {!failure ? (
        <Loading>{t('Loading the photos…')}</Loading>
      ) : failure.status === 404 ? (
        <>
          <h1 className="text-title2">{t('This gallery is not available')}</h1>
          <p className="max-w-md text-body">
            {t('The link has ended, or part of it is missing. Ask the person who sent it to you.')}
          </p>
        </>
      ) : (
        <LoadFailed onRetry={() => visit.load()}>{failure.message}</LoadFailed>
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
        <Field
          label={t('Password')}
          hint={t('You got it from the person who sent you the link.')}
          error={error}
        >
          {(field) => (
            <input
              type="password"
              name="password"
              autoComplete="off"
              required
              autoFocus
              {...field}
            />
          )}
        </Field>
        <button type="submit" disabled={pending} className="btn btn--primary w-full">
          {t('Show the photos')}
        </button>
      </form>
    </main>
  )
}

function Open({ visit, gallery }: { visit: Visit; gallery: Gallery }) {
  const { token } = visit
  const drafts = usePhotoDrafts()
  const [open, setOpen] = useState<{ number: number; among: ReadonlySet<number> } | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [sending, setSending] = useState(false)
  const sent = !!gallery.me?.sent
  // Nothing is left to do after sending.
  const purpose = gallery.selection && sent ? null : purposeOf(gallery)
  const [guided, setGuided] = useState(() => !!purpose && !wasClosed(purpose))
  /** A tap on a photo selects it instead of opening it. */
  const [selecting, setSelecting] = useState(false)
  /** Where a range with Shift begins. */
  const last = useRef<number | null>(null)
  /** Photos whose selection was just taken back, all at once. */
  const [cleared, setCleared] = useState<number[]>([])
  const { photos, comments } = gallery
  const cover = photos.find((photo) => photo.number === gallery.cover)
  const talked = new Map<number, number>()
  for (const { number } of comments)
    if (number !== null) talked.set(number, (talked.get(number) ?? 0) + 1)
  const general = comments.filter((comment) => comment.number === null)
  const lists: Record<Filter, Photo[]> = {
    all: photos,
    chosen: photos.filter((photo) => photo.chosen),
    comments: photos.filter((photo) => talked.has(photo.number)),
  }
  const chosen = lists.chosen.length
  const shown = lists[filter]
  const selected = filter === 'comments' ? shown.filter((photo) => photo.chosen) : lists.chosen
  const mayDownload = canDownload(gallery)
  const maySelect = canSelect(gallery)
  const isSelecting = selecting && maySelect
  /** What has arrived already, but does not say that the visitor is done. */
  const said = comments.some((comment) => comment.mine) || photos.some((photo) => photo.stars > 0)

  const toggle = (photo: Photo, to: number, range: boolean) => {
    setCleared([])
    const previous = last.current
    last.current = photo.number
    const from =
      range && previous !== null ? shown.findIndex((item) => item.number === previous) : -1
    if (from < 0) void visit.mark(photo, { chosen: !photo.chosen })
    else {
      const first = Math.min(from, to)
      const numbers: number[] = []
      for (let i = first; i <= Math.max(from, to); i++) numbers.push(shown[i].number)
      void visit.choose(numbers, true)
    }
  }
  const selectAll = () => {
    setCleared([])
    void visit.choose(
      shown.map(({ number }) => number),
      true
    )
  }
  const clear = async () =>
    setCleared(
      await visit.choose(
        selected.map(({ number }) => number),
        false
      )
    )
  const filters: [Filter, string][] = [['all', t('All')]]
  if (gallery.selection || maySelect) filters.push(['chosen', t('Selected')])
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
                gallery.complete === false
                  ? count(
                      photos.length,
                      '{n} photo · more are being added',
                      '{n} photos · more are being added'
                    )
                  : count(photos.length, '{n} photo', '{n} photos'),
                gallery.ends_at
                  ? t('available until {date}', { date: formatDate(gallery.ends_at) })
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
            {gallery.downloads && gallery.downloads_paused ? (
              <p className="field-hint mt-5">
                {t('Much was loaded today. You can download the photos again tomorrow.')}
              </p>
            ) : mayDownload ? (
              <div className="mt-5">
                <div className="flex flex-wrap justify-center gap-2">
                  <DownloadLink
                    token={token}
                    photos={photos}
                    all
                    primary={!gallery.selection && !chosen}
                  />
                  {gallery.selection && chosen && chosen < photos.length ? (
                    <DownloadLink token={token} photos={lists.chosen} />
                  ) : null}
                </div>
                <PhoneHint />
              </div>
            ) : null}
          </div>
        </header>
        <main className="@container safe-x">
          {guided && purpose ? (
            <div className="px-4">
              <Guide
                gallery={gallery}
                onClose={() => {
                  setGuided(false)
                  rememberClosed(purpose)
                }}
              />
            </div>
          ) : null}
          {filters.length > 1 ? (
            <div className="no-scrollbar flex overflow-x-auto px-3 pb-2 *:mx-auto *:min-w-max *:flex-shrink-0">
              <ViewSegments
                label={t('Which photos')}
                options={filters.map(([value, name]) => ({
                  value,
                  label: `${name} ${formatNumber(lists[value].length)}`,
                }))}
                value={filter}
                onChange={setFilter}
              />
            </div>
          ) : null}
          {purpose ? (
            // Stays in sight, so that "Done" is there after a long way down.
            <div className="sticky top-0 z-10 flex min-h-control flex-wrap items-center justify-center gap-2 bg-surface-subtle px-3 py-2">
              {isSelecting ? (
                <>
                  <button
                    type="button"
                    disabled={selected.length === shown.length}
                    onClick={selectAll}
                    className="btn btn--secondary"
                  >
                    {t('Select all ({n})', { n: formatNumber(shown.length) })}
                  </button>
                  <button
                    type="button"
                    disabled={!selected.length}
                    onClick={() => void clear()}
                    className="btn btn--secondary"
                  >
                    {t('Clear selection ({n})', { n: formatNumber(selected.length) })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelecting(false)}
                    className="btn btn--primary"
                  >
                    {t('Done')}
                  </button>
                </>
              ) : (
                <>
                  {maySelect && photos.length ? (
                    <button
                      type="button"
                      onClick={() => setSelecting(true)}
                      className="btn btn--secondary"
                    >
                      {t('Select')}
                    </button>
                  ) : null}
                  {guided ? null : (
                    <button
                      type="button"
                      onClick={() => setGuided(true)}
                      className="btn btn--plain"
                    >
                      {t('How it works')}
                    </button>
                  )}
                </>
              )}
            </div>
          ) : null}
          {isSelecting ? (
            <p className="field-hint px-4 pb-3 text-center">
              {t('Tap the photos that you like.')}
              <span className="pointer-coarse:hidden">
                {' '}
                {t('With Shift, a click selects all in between.')}
              </span>
            </p>
          ) : null}
          {shown.length ? (
            // Rows of equal height: each photo grows with its shape.
            <ul className="flex flex-wrap gap-1 px-1 pb-8 [--row:8rem] @min-[40rem]:[--row:13rem] @5xl:gap-2 @5xl:px-6 @5xl:[--row:17rem]">
              {shown.map((photo, index) => (
                <Tile
                  key={photo.number}
                  visit={visit}
                  gallery={gallery}
                  photo={photo}
                  comments={talked.get(photo.number) ?? 0}
                  selecting={isSelecting}
                  onToggle={(range) => toggle(photo, index, range)}
                  onOpen={() =>
                    setOpen({
                      number: photo.number,
                      among: new Set(shown.map(({ number }) => number)),
                    })
                  }
                />
              ))}
              {/* Keeps the last row from growing over the whole width. */}
              <li aria-hidden="true" className="h-0 grow-[8]" />
            </ul>
          ) : (
            <p className="px-4 pb-16 pt-8 text-center text-body text-text-muted">
              {filter === 'chosen'
                ? t('Nothing selected yet. Tap the circle on a photo.')
                : filter === 'comments'
                  ? t('No photo has a comment yet.')
                  : t('There are no photos here yet.')}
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
      {!open ? <SaveStatus visit={visit} /> : null}
      {cleared.length && !visit.saveError && !sent ? (
        <div role="status" className="message mx-3 mb-2 flex flex-wrap items-center gap-2">
          <span className="flex-1">
            {count(
              cleared.length,
              '{n} photo is no longer selected.',
              '{n} photos are no longer selected.'
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              setCleared([])
              void visit.choose(cleared, true)
            }}
            className="btn btn--secondary"
          >
            {t('Undo')}
          </button>
        </div>
      ) : null}
      {!gallery.selection && chosen ? (
        <div className="@container safe-x safe-bottom border-t border-border bg-surface">
          <div className="flex items-center gap-x-3 gap-y-2 px-4 py-2 @max-[40rem]:flex-col @max-[40rem]:items-stretch @5xl:px-6">
            <p role="status" className="min-w-0 flex-1 text-body @max-[40rem]:text-center">
              <Chosen chosen={chosen} />
            </p>
            <DownloadLink token={token} photos={lists.chosen} primary />
          </div>
        </div>
      ) : null}
      {gallery.selection ? (
        <div className="@container safe-x safe-bottom border-t border-border bg-surface">
          <div className="flex items-center gap-x-3 gap-y-2 px-4 py-2 @max-[40rem]:flex-col @max-[40rem]:items-stretch @5xl:px-6">
            <p role="status" className="min-w-0 flex-1 text-body @max-[40rem]:text-center">
              {sent ? (
                <Sent chosen={chosen} at={gallery.me?.sent_at} />
              ) : (
                <Chosen chosen={chosen} limit={gallery.selection_limit} />
              )}
            </p>
            {sent ? null : (
              <button
                type="button"
                disabled={visit.unsaved || (!chosen && !said)}
                onClick={() => setSending(true)}
                className="btn btn--primary min-w-0 @min-[40rem]:max-w-sm"
              >
                <span className="truncate">{sendLabel(gallery.sender)}</span>
              </button>
            )}
          </div>
        </div>
      ) : null}
      {open ? (
        <Viewer
          visit={visit}
          drafts={drafts}
          gallery={gallery}
          photos={photos.filter((photo) => open.among.has(photo.number))}
          number={open.number}
          onOpen={(number) => setOpen({ ...open, number })}
          onClose={() => setOpen(null)}
        />
      ) : null}
      <SendDialog
        open={sending}
        visit={visit}
        gallery={gallery}
        chosen={chosen}
        onClose={() => setSending(false)}
      />
      {visit.asksName ? <NameDialog visit={visit} sender={gallery.sender} /> : null}
    </div>
  )
}

/** Stays, so that nobody wonders later whether it has worked. */
const Sent = ({ chosen, at }: { chosen: number; at?: string | null }) => (
  <>
    <strong>
      {at
        ? t('Selection sent on {date}.', { date: formatDate(at) })
        : t('Your selection was sent.')}
    </strong>{' '}
    {chosen ? `${count(chosen, '{n} photo.', '{n} photos.')} ` : null}
    {t('You do not have to do anything else.')}
  </>
)

function Chosen({ chosen, limit }: { chosen: number; limit?: number | null }) {
  const strong = [<strong className="tabular-nums" />]
  if (!limit) return rich('<0>{chosen}</0> selected', strong, { chosen })
  if (chosen <= limit) return rich('<0>{chosen} of {limit}</0> selected', strong, { chosen, limit })
  return rich('<0>{chosen} of {limit}</0> selected, {value} more than agreed', strong, {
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
  selecting,
  onToggle,
  onOpen,
}: {
  visit: Visit
  gallery: Gallery
  photo: Photo
  comments: number
  /** The whole photo selects, not only its circle. */
  selecting: boolean
  onToggle: (range: boolean) => void
  onOpen: () => void
}) {
  const { number, width, height, chosen, stars } = photo
  const locked = !!gallery.me?.sent
  const select = t('Select photo {value}', { value: number })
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
        onClick={(event) => {
          const keys = event.shiftKey || event.ctrlKey || event.metaKey
          if (selecting || (keys && canSelect(gallery))) onToggle(event.shiftKey)
          else onOpen()
        }}
        aria-pressed={selecting ? chosen : undefined}
        aria-label={selecting ? select : t('Open photo {value}', { value: number })}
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
      {selecting ? (
        <span className="pointer-events-none absolute right-0 top-0 flex h-control w-control items-center justify-center">
          <SelectMark selected={chosen} />
        </span>
      ) : canSelect(gallery) || (locked && chosen) ? (
        <button
          type="button"
          aria-pressed={chosen}
          aria-label={select}
          disabled={locked}
          onClick={(event) => onToggle(event.shiftKey)}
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
