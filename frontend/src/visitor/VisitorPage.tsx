import { useEffect, useRef, useState } from 'react'
import Disclosure from '../components/Disclosure'
import Field from '../components/Field'
import LoadFailed from '../components/LoadFailed'
import Loading from '../components/Loading'
import NoResults from '../components/NoResults'
import ViewSegments from '../components/ViewSegments'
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
import { GalleryIntro, GalleryPhoto } from './GalleryIntro'
import { Guide, purposeOf } from './Guide'
import { SaveStatus } from './SaveStatus'
import { Comments, Composer, usePhotoDrafts } from './Talk'
import { useGallery, type Visit } from './useGallery'
import { Viewer } from './Viewer'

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
  const filterBar = useRef<HTMLDivElement>(null)
  const sentStatus = useRef<HTMLParagraphElement>(null)
  const returnFocus = useRef<'filters' | 'sent' | null>(null)
  // Both actions remove their own buttons. Focus the result once it has its new state.
  useEffect(() => {
    if (returnFocus.current === 'filters') {
      filterBar.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus()
    } else if (returnFocus.current === 'sent') {
      sentStatus.current?.focus()
    }
    returnFocus.current = null
  }, [filter, sending])
  // Nothing is left to do after sending.
  const purpose = gallery.selection && sent ? null : purposeOf(gallery)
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
  const series = photos.length > 1
  // Keep the editor mounted while more photos arrive so a draft and its focus survive.
  const [discussBesidePhoto] = useState(photos.length === 1 && gallery.complete !== false)
  const shown = series ? lists[filter] : photos
  const selected = filter === 'comments' ? shown.filter((photo) => photo.chosen) : lists.chosen
  const mayDownload = canDownload(gallery)
  const maySelect = canSelect(gallery)
  const isSelecting = series && selecting && maySelect && !!shown.length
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

  // A different cover opens the photo in its original place in the series.
  // Never take a photo out of order when selecting a range or filtering.
  const lead = filter === 'all' && !isSelecting && cover ? cover : shown[0]
  const separateCover = lead !== shown[0]
  const firstInGrid = separateCover ? 0 : 1
  const picture = (photo: Photo, index: number, featured = false) => (
    <GalleryPhoto
      key={`${photo.number}-${photo.version}`}
      src={photoUrl(token, photo, featured ? 'preview' : 'thumb')}
      photo={photo}
      featured={featured}
      coverOnly={featured && separateCover}
      comments={talked.get(photo.number) ?? 0}
      selectable={maySelect}
      locked={sent}
      selecting={isSelecting}
      onToggle={(range) => toggle(photo, index, range)}
      onOpen={() =>
        setOpen({
          number: photo.number,
          among: new Set(shown.map(({ number }) => number)),
        })
      }
    />
  )

  const discussion =
    gallery.comments_allowed || general.length ? (
      <section className="mx-auto max-w-xl border-t border-border pt-2">
        <Disclosure
          bare
          title={t('About the whole gallery')}
          open={general.length ? true : undefined}
        >
          {general.length ? <Comments comments={general} onTakeBack={visit.takeBack} /> : null}
          {gallery.comments_allowed ? (
            <Composer
              filled={false}
              label={t('Write to the photographer')}
              onSend={(text) => visit.comment(null, text, null)}
            />
          ) : null}
        </Disclosure>
      </section>
    ) : null

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [container-type:size]">
        <main className="safe-x safe-top flex flex-auto flex-col justify-center">
          <div className="page space-y-5 @5xl:space-y-8">
            {series && (filters.length > 1 || maySelect) ? (
              <div className="sticky top-0 z-10 flex flex-wrap items-center justify-center gap-2 bg-surface-subtle py-1">
                {filters.length > 1 ? (
                  <div
                    ref={filterBar}
                    className="no-scrollbar max-w-full overflow-x-auto *:min-w-max"
                  >
                    <ViewSegments
                      label={t('Which photos')}
                      options={filters.map(([value, name]) => ({
                        value,
                        label: `${name} ${formatNumber(lists[value].length)}`,
                      }))}
                      value={filter}
                      onChange={(value) => {
                        setFilter(value)
                        if (!shown.length || !lists[value].length) setSelecting(false)
                      }}
                    />
                  </div>
                ) : null}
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
                      className="btn btn--secondary"
                    >
                      {t('Done')}
                    </button>
                  </>
                ) : maySelect && shown.length ? (
                  <button
                    type="button"
                    onClick={() => setSelecting(true)}
                    className="btn btn--secondary"
                  >
                    {t('Select')}
                  </button>
                ) : null}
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
            {photos.length && !shown.length ? (
              <NoResults
                message={
                  filter === 'chosen'
                    ? t('Nothing selected yet.')
                    : t('No photo has a comment yet.')
                }
                onReset={() => {
                  returnFocus.current = 'filters'
                  setSelecting(false)
                  setFilter('all')
                }}
              />
            ) : null}
            <GalleryIntro gallery={gallery} photo={lead && picture(lead, 0, true)}>
              {gallery.downloads && gallery.downloads_paused ? (
                <p className="field-hint">
                  {t('Much was loaded today. You can download the photos again tomorrow.')}
                </p>
              ) : mayDownload ? (
                <div>
                  <div className="flex flex-wrap gap-2">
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
                  <PhoneHint single={!series} />
                </div>
              ) : null}
              {purpose && shown.length ? <Guide key={purpose} gallery={gallery} /> : null}
              {discussBesidePhoto ? discussion : null}
            </GalleryIntro>
            {shown.length > firstInGrid ? (
              <ul className="flex flex-wrap gap-1 [--row:8rem] @min-[40rem]:[--row:13rem] @5xl:gap-2 @5xl:[--row:17rem]">
                {shown.slice(firstInGrid).map((photo, index) => (
                  <li
                    key={photo.number}
                    style={{
                      flexGrow: photo.width / photo.height,
                      flexBasis: `calc(var(--row) * ${photo.width / photo.height})`,
                      aspectRatio: `${photo.width} / ${photo.height}`,
                    }}
                    className="relative max-h-[80dvh] min-w-0"
                  >
                    {picture(photo, index + firstInGrid)}
                  </li>
                ))}
                {/* Keeps the last row from growing over the whole width. */}
                <li aria-hidden="true" className="h-0 grow-[8]" />
              </ul>
            ) : !photos.length ? (
              <p className="text-center text-body text-text-muted">
                {t('There are no photos here yet.')}
              </p>
            ) : null}
            {discussBesidePhoto ? null : discussion}
          </div>
        </main>
        <footer className="safe-x flex shrink-0 flex-wrap justify-center gap-x-4 border-t border-border px-4 text-caption text-text-muted">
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
            <p
              ref={sentStatus}
              role="status"
              tabIndex={sent ? -1 : undefined}
              className="min-w-0 flex-1 text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus @max-[40rem]:text-center"
            >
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
                <span className="[overflow-wrap:anywhere]">{t('Send selection')}</span>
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
        onClose={() => {
          if (sent) returnFocus.current = 'sent'
          setSending(false)
        }}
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
