import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import Field from '../../components/Field'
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
import { LeftOutNote } from '../phone/PhoneNotes'
import { t } from '../../shared/i18n'
import { countPages, countPhotos } from '../../shared/countPhotos'

export type ChosenPhoto = { id: string; ratio?: number; video?: boolean }

const PER_PAGE = [1, 2, 3, 4, 6, 9, 12]
const FORMAT_KEY = 'arciva.creation-format'

const lastFormat = () => {
  const id = localStorage.getItem(FORMAT_KEY)
  return FORMATS.find((format) => format.id === id) ?? FORMATS[0]
}

type Kind = 'pages' | 'book' | 'film'
const KINDS: { value: Kind; label: string }[] = [
  { value: 'pages', label: t('Pages') },
  { value: 'book', label: t('Photo book') },
  { value: 'film', label: t('Film') },
]
const FILL = [
  { value: 'whole', label: t('Whole photo') },
  { value: 'fill', label: t('Fill') },
]
const HINTS = {
  book: t(
    'A cover with the title, and pages with your photos in this order. You can change every page.'
  ),
  film: t('The pages follow each other in a video. You choose how long they are shown.'),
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

/** Starts a draft with the chosen photos, and opens it. */
export default function NewCreationDialog({
  photos: chosen,
  leftOut = 0,
  projectId,
  title: suggestedTitle,
  kind: wantedKind = 'pages',
  onClose,
}: {
  photos: ChosenPhoto[]
  /** Photos that the server does not have yet. */
  leftOut?: number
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
        title: title.trim() || t('Untitled'),
        project_id: projectId,
        document: book
          ? newBook(ids, format, { perPage, ratios, title: title.trim() || t('Untitled') })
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
      title={t('New collage, book or film')}
      subtitle={photos.length ? countPhotos(photos.length) : undefined}
      onClose={onClose}
      closeDisabled={create.isPending}
      formId={formId}
      primaryLabel={create.isPending ? t('Creating…') : t('Create')}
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
        <LeftOutNote number={leftOut} />
        <SegmentedChoice
          label={t('What it becomes')}
          name="creation-kind"
          disabled={create.isPending}
          options={KINDS}
          value={kind}
          onChange={chooseKind}
        />
        {kind !== 'pages' ? <p className="field-hint">{HINTS[kind]}</p> : null}
        <Field label={t('Format')}>
          {(field) => (
            <select
              {...field}
              value={format.id}
              disabled={create.isPending}
              onChange={({ target }) =>
                setFormat(FORMATS.find(({ id }) => id === target.value) ?? FORMATS[0])
              }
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
          )}
        </Field>
        {!film && videos.size ? (
          <p className="field-hint">{t('Only a film can show videos. They are left out here.')}</p>
        ) : null}
        {photos.length > 1 ? (
          <Field
            label={t('Photos on a page')}
            hint={tooMany ? undefined : countPages(pages)}
            error={
              tooMany
                ? t('{pages} are too many. Up to {MAX_PAGES} are possible.', {
                    pages: countPages(pages),
                    MAX_PAGES,
                  })
                : undefined
            }
          >
            {(field) => (
              <select
                {...field}
                value={perPage}
                disabled={create.isPending}
                onChange={({ target }) => setPerPage(Number(target.value))}
              >
                {book ? (
                  <option value={0}>{t('Different from page to page')}</option>
                ) : photos.length <= MAX_ITEMS ? (
                  <option value={0}>{t('All on one page')}</option>
                ) : null}
                {PER_PAGE.filter((count) => count < photos.length).map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
        {photos.length && !book ? (
          <div>
            <SegmentedChoice
              label={t('Photo in its place')}
              labelled
              name="creation-fill"
              disabled={create.isPending}
              options={FILL}
              value={fill ? 'fill' : 'whole'}
              onChange={(value) => setFill(value === 'fill')}
            />
            <p className="field-hint">{t('“Fill” cuts the edges off.')}</p>
          </div>
        ) : null}
        <Field label={t('Title')}>
          {(field) => (
            <input
              {...field}
              value={title}
              disabled={create.isPending}
              maxLength={120}
              onChange={({ target }) => setTitle(target.value)}
              placeholder={t('Untitled')}
              enterKeyHint="done"
            />
          )}
        </Field>
        {create.error ? (
          <p role="alert" className="field-error">
            {t('Could not create the draft. {message}', { message: create.error.message })}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
