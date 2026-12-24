import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import ModalShell from '../../components/modals/ModalShell'
import { createCreation } from '../../shared/api/creations'
import { FORMAT_GROUPS, FORMATS, MAX_ITEMS, MAX_PAGES, newDocument } from './document'

export type ChosenPhoto = { id: string; ratio?: number }

const PER_PAGE = [1, 2, 3, 4, 6, 9, 12]
const FORMAT_KEY = 'arciva.creation-format'

const lastFormat = () => {
  const id = localStorage.getItem(FORMAT_KEY)
  return FORMATS.find((format) => format.id === id) ?? FORMATS[0]
}

const countPages = (count: number) => `${count} page${count === 1 ? '' : 's'}`

/** Starts a draft with the chosen photos, and opens it. */
export default function NewCreationDialog({
  photos,
  projectId,
  title: suggestedTitle,
  onClose,
}: {
  photos: ChosenPhoto[]
  /** The project whose edits the photos have. */
  projectId: string | null
  title: string
  onClose: () => void
}) {
  const formId = useId()
  const navigate = useNavigate()
  const [title, setTitle] = useState(suggestedTitle)
  const [format, setFormat] = useState(lastFormat)
  const [perPage, setPerPage] = useState(photos.length <= MAX_ITEMS ? 0 : 1)
  const [fill, setFill] = useState(true)
  const onOne = Math.min(perPage || Math.max(1, photos.length), MAX_ITEMS)
  const pages = Math.max(1, Math.ceil(photos.length / onOne))
  const create = useMutation({
    mutationFn: () =>
      createCreation({
        kind: format.unit === 'px' ? 'post' : 'collage',
        title: title.trim() || 'Untitled',
        project_id: projectId,
        document: newDocument(
          photos.map(({ id }) => id),
          format,
          {
            perPage: onOne,
            fill,
            ratios: Object.fromEntries(photos.map(({ id, ratio }) => [id, ratio])),
          }
        ),
      }),
    onSuccess: ({ id }) => {
      localStorage.setItem(FORMAT_KEY, format.id)
      navigate(`/creations/${id}`)
    },
  })
  const tooMany = pages > MAX_PAGES

  return createPortal(
    <ModalShell
      title="New collage or post"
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
        <label className="field-label">
          Format
          <select
            value={format.id}
            onChange={({ target }) =>
              setFormat(FORMATS.find(({ id }) => id === target.value) ?? FORMATS[0])
            }
            className="field"
          >
            {FORMAT_GROUPS.map((group) => (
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
        {photos.length > 1 ? (
          <label className="field-label">
            Photos on a page
            <select
              value={perPage}
              onChange={({ target }) => setPerPage(Number(target.value))}
              className="field"
            >
              {photos.length <= MAX_ITEMS ? <option value={0}>All on one page</option> : null}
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
        {photos.length ? (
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
