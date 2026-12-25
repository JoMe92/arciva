import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import ModalShell from '../../components/modals/ModalShell'
import SegmentedChoice from '../../components/SegmentedChoice'
import { createCreation } from '../../shared/api/creations'
import {
  bookPages,
  groupsOf,
  FORMAT_GROUPS,
  FORMATS,
  MAX_ITEMS,
  MAX_PAGES,
  newBook,
  newDocument,
} from './document'
import { pageSeconds } from './videoLength'

export type ChosenPhoto = { id: string; ratio?: number; video?: boolean }

const PER_PAGE = [1, 2, 3, 4, 6, 9, 12]
const FORMAT_KEY = 'arciva.creation-format'

const lastFormat = () => {
  const id = localStorage.getItem(FORMAT_KEY)
  return FORMATS.find((format) => format.id === id) ?? FORMATS[0]
}

type Kind = 'pages' | 'book' | 'film'
const KINDS: { value: Kind; label: string }[] = [
  { value: 'pages', label: 'Pages' },
  { value: 'book', label: 'Photo book' },
  { value: 'film', label: 'Film' },
]
const HINTS = {
  book: 'A cover with the title, and pages with your photos in this order. You can change every page.',
  film: 'The pages follow each other in a video. You choose how long they are shown.',
}
const groupsIn = (unit: 'px' | 'mm') =>
  FORMAT_GROUPS.filter(({ formats }) => formats[0].unit === unit)
const GROUPS = { pages: FORMAT_GROUPS, book: groupsIn('mm'), film: groupsIn('px') }

const usualFormat = (kind: Kind) =>
  kind === 'pages'
    ? lastFormat()
    : FORMATS.find(({ id }) => id === (kind === 'film' ? 'wide' : 'a4-landscape'))!
const usualPerPage = (kind: Kind, photos: number) =>
  kind === 'film' || (kind === 'pages' && photos > MAX_ITEMS) ? 1 : 0

const countPages = (count: number) => `${count} page${count === 1 ? '' : 's'}`

/** Starts a draft with the chosen photos, and opens it. */
export default function NewCreationDialog({
  photos: chosen,
  projectId,
  title: suggestedTitle,
  kind: wantedKind = 'pages',
  onClose,
}: {
  photos: ChosenPhoto[]
  /** The project whose edits the photos have. */
  projectId: string | null
  title: string
  kind?: Kind
  onClose: () => void
}) {
  const formId = useId()
  const navigate = useNavigate()
  // Only a film can show videos.
  const videos = new Set(chosen.filter(({ video }) => video).map(({ id }) => id))
  const startKind = videos.size && videos.size === chosen.length ? 'film' : wantedKind
  const [kind, setKind] = useState(startKind)
  const film = kind === 'film'
  const photosFor = (kind: Kind) => (kind === 'film' ? chosen : chosen.filter((p) => !p.video))
  const photos = photosFor(kind)
  const book = kind === 'book'
  const [title, setTitle] = useState(suggestedTitle)
  const [format, setFormat] = useState(() => usualFormat(startKind))
  const [perPage, setPerPage] = useState(() => usualPerPage(startKind, photosFor(startKind).length))
  // In a film, photos of another shape than the screen are shown as a whole.
  const [fill, setFill] = useState(startKind !== 'film')
  const chooseKind = (next: Kind) => {
    setKind(next)
    setFill(next !== 'film')
    setPerPage(usualPerPage(next, photosFor(next).length))
    setFormat(usualFormat(next))
  }
  const ids = photos.map(({ id }) => id)
  const onOne = Math.min(perPage || Math.max(1, photos.length), MAX_ITEMS)
  const pages = book
    ? 1 + bookPages(photos.length, perPage).length
    : groupsOf(ids, onOne, videos).length
  const ratios = Object.fromEntries(photos.map(({ id, ratio }) => [id, ratio]))
  const create = useMutation({
    mutationFn: async () => {
      const seconds = film ? await pageSeconds([...videos]) : {}
      return createCreation({
        kind: kind !== 'pages' ? kind : format.unit === 'px' ? 'post' : 'collage',
        title: title.trim() || 'Untitled',
        project_id: projectId,
        document: book
          ? newBook(ids, format, { perPage, ratios, title: title.trim() || 'Untitled' })
          : newDocument(ids, format, { perPage: onOne, fill, film, ratios, videos, seconds }),
      })
    },
    onSuccess: ({ id }) => {
      if (kind === 'pages') localStorage.setItem(FORMAT_KEY, format.id)
      navigate(`/creations/${id}`)
    },
  })
  const tooMany = pages > MAX_PAGES

  return createPortal(
    <ModalShell
      title="New collage, book or film"
      subtitle={
        photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'}` : undefined
      }
      onClose={onClose}
      closeDisabled={create.isPending}
      formId={formId}
      primaryLabel={create.isPending ? 'Creating…' : 'Create'}
      primaryDisabled={create.isPending || tooMany}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          if (!create.isPending && !tooMany) create.mutate()
        }}
        className="space-y-4"
      >
        <SegmentedChoice
          label="What it becomes"
          name="creation-kind"
          options={KINDS}
          value={kind}
          onChange={chooseKind}
        />
        {kind !== 'pages' ? <p className="field-hint">{HINTS[kind]}</p> : null}
        <label className="field-label">
          Format
          <select
            value={format.id}
            onChange={({ target }) =>
              setFormat(FORMATS.find(({ id }) => id === target.value) ?? FORMATS[0])
            }
            className="field"
          >
            {GROUPS[kind].map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.formats.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {!film && videos.size ? (
          <p className="field-hint">Only a film can show videos. They are left out here.</p>
        ) : null}
        {photos.length > 1 ? (
          <label className="field-label">
            Photos on a page
            <select
              value={perPage}
              onChange={({ target }) => setPerPage(Number(target.value))}
              className="field"
            >
              {book ? (
                <option value={0}>Different from page to page</option>
              ) : photos.length <= MAX_ITEMS ? (
                <option value={0}>All on one page</option>
              ) : null}
              {PER_PAGE.filter((count) => count < photos.length).map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
            <span className={tooMany ? 'field-error' : 'field-hint'}>
              {tooMany
                ? `${countPages(pages)} are too many. Up to ${MAX_PAGES} are possible.`
                : countPages(pages)}
            </span>
          </label>
        ) : null}
        {photos.length && !book ? (
          <label className="flex min-h-control items-center gap-2.5 text-body">
            <input
              type="checkbox"
              checked={fill}
              onChange={({ target }) => setFill(target.checked)}
              className="accent-primary"
            />
            Fill the places, and cut the edges off
          </label>
        ) : null}
        <label className="field-label">
          Title
          <input
            value={title}
            maxLength={120}
            onChange={({ target }) => setTitle(target.value)}
            placeholder="Untitled"
            enterKeyHint="done"
            className="field"
          />
        </label>
        {create.error ? (
          <p role="alert" className="field-error">
            Could not create the draft. {create.error.message}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
