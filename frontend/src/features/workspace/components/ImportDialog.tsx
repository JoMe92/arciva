import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../../components/modals/ModalShell'
import { droppedFiles, folderOf, pathOf } from '../../../shared/droppedFiles'
import {
  extensionOf,
  isMediaFile,
  isTouchDevice,
  isVideoFile,
  mediaLabel,
  photoFiles,
} from '../../../shared/photoFiles'
import { chooseCard, type Card } from '../../../shared/card'
import { hasPlugin } from '../../../shared/native'
import { formatBytes } from '../photoFacts'
import ImportFromCard from './ImportFromCard'
import ImportFromLibrary from './ImportFromLibrary'
import { CheckIcon, ChevronRightIcon } from './icons'

type ChosenPhoto = { key: string; file: File; url: string; selected: boolean }

export type ImportDialogProps = {
  /** Without one, the photos go into the library only. */
  projectId?: string
  projectName?: string
  onClose: () => void
  /** Photos of this device to upload. */
  onFiles: (files: File[]) => void
  /** Photos of the library were added to the project. */
  onAdded?: () => void
}

const pill = 'h-11 rounded-full border px-5 text-[14px]'
const quiet = `${pill} border-[var(--border,#E1D3B9)]`
const primary = `${pill} border-transparent bg-[var(--primary,#A56A4A)] font-semibold text-[var(--primary-contrast,#FFFFFF)] disabled:opacity-50`

const keyOf = (file: File) => [pathOf(file), file.size, file.lastModified].join('/')

function PhotoTile({ photo, onToggle }: { photo: ChosenPhoto; onToggle: () => void }) {
  // Not every browser can show every format that can be imported.
  const { file, url, selected } = photo
  const [failed, setFailed] = useState(() => isVideoFile(file.name))
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={file.name}
      title={file.name}
      onClick={onToggle}
      className={`relative aspect-square overflow-hidden rounded-lg bg-[var(--sand-100,#F3EBDD)] [content-visibility:auto] ${selected ? '' : 'opacity-45'}`}
    >
      {failed ? (
        <span className="flex h-full flex-col items-center justify-center gap-1 px-2 text-xs">
          <span className="font-semibold uppercase">{extensionOf(file.name)}</span>
          <span className="w-full truncate text-center text-[11px] text-[var(--text-muted,#6B645B)]">
            {file.name}
          </span>
        </span>
      ) : (
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
      <span
        aria-hidden="true"
        className={`absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white shadow ${selected ? 'bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)]' : 'bg-black/20'}`}
      >
        {selected ? <CheckIcon className="h-4 w-4" /> : null}
      </span>
    </button>
  )
}

type ChosenFolder = { path: string; photos: ChosenPhoto[] }

/** The photos by their folders, which are in the order of their names. */
function groupByFolder(photos: ChosenPhoto[]): ChosenFolder[] {
  const folders = new Map<string, ChosenPhoto[]>()
  for (const photo of photos) {
    const path = folderOf(photo.file)
    const known = folders.get(path)
    if (known) known.push(photo)
    else folders.set(path, [photo])
  }
  return [...folders]
    .map(([path, inside]) => ({ path, photos: inside }))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }))
}

const tiles = 'grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-2'

/** A whole year has too many photos to show, so they are only shown on request. */
function FolderRow({
  folder,
  onSelect,
  onToggle,
}: {
  folder: ChosenFolder
  onSelect: (selected: boolean) => void
  onToggle: (photo: ChosenPhoto) => void
}) {
  const [open, setOpen] = useState(false)
  const { path, photos } = folder
  const chosen = photos.filter((photo) => photo.selected).length
  const name = path || 'Without a folder'
  return (
    <li className="border-b border-border last:border-0">
      <div className="flex items-center gap-1">
        <label className="flex min-h-control min-w-0 flex-1 items-center gap-3 py-2 pl-3 text-body">
          <input
            type="checkbox"
            checked={chosen > 0}
            ref={(input) => {
              if (input) input.indeterminate = chosen > 0 && chosen < photos.length
            }}
            onChange={() => onSelect(!chosen)}
            aria-label={name}
            className="h-4 w-4 flex-shrink-0 accent-primary"
          />
          <span className="min-w-0">
            <span className="block break-words font-semibold">{name}</span>
            <span className="block text-caption text-text-muted">
              {chosen && chosen < photos.length ? `${chosen} of ` : ''}
              {mediaLabel(photos.map(({ file }) => file.name))}
            </span>
          </span>
        </label>
        <button
          type="button"
          aria-expanded={open}
          aria-label={`Photos in ${name}`}
          onClick={() => setOpen(!open)}
          className="flex h-control w-control flex-shrink-0 items-center justify-center"
        >
          <ChevronRightIcon
            className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>
      {open ? (
        <div className={`${tiles} px-3 pb-3`}>
          {photos.map((photo) => (
            <PhotoTile key={photo.key} photo={photo} onToggle={() => onToggle(photo)} />
          ))}
        </div>
      ) : null}
    </li>
  )
}

/** Brings photos of this device or of the library into the project. */
export default function ImportDialog({
  projectId,
  projectName,
  onClose,
  onFiles,
  onAdded,
}: ImportDialogProps) {
  const [fromLibrary, setFromLibrary] = useState(false)
  const [card, setCard] = useState<Card | null>(null)
  const [cardError, setCardError] = useState<string | null>(null)
  const [readingCard, setReadingCard] = useState(false)
  const [photos, setPhotos] = useState<ChosenPhoto[]>([])
  const [leftOut, setLeftOut] = useState(0)
  const [unreadable, setUnreadable] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const filesRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const urls = useRef<string[]>([])
  const [touch] = useState(isTouchDevice)

  useEffect(
    () => () => {
      urls.current.forEach((url) => URL.revokeObjectURL(url))
      urls.current = []
    },
    []
  )

  const chosen = useMemo(() => photos.filter((photo) => photo.selected), [photos])
  const size = useMemo(() => chosen.reduce((sum, { file }) => sum + file.size, 0), [chosen])

  const folders = useMemo(() => groupByFolder(photos), [photos])
  const toggle = (photo: ChosenPhoto) =>
    setPhotos((all) =>
      all.map((other) =>
        other.key === photo.key ? { ...other, selected: !other.selected } : other
      )
    )

  const add = (files: File[], failed: string[] = []) => {
    setUnreadable(failed)
    if (!files.length) return
    const known = new Set(photos.map((photo) => photo.key))
    const usable = files.filter(isMediaFile)
    const added: ChosenPhoto[] = []
    for (const file of usable) {
      const key = keyOf(file)
      if (known.has(key)) continue
      known.add(key)
      const url = URL.createObjectURL(file)
      urls.current.push(url)
      added.push({ key, file, url, selected: true })
    }
    setLeftOut(files.length - usable.length)
    setPhotos([...photos, ...added])
  }

  const clear = () => {
    urls.current.forEach((url) => URL.revokeObjectURL(url))
    urls.current = []
    setPhotos([])
    setLeftOut(0)
    setUnreadable([])
  }

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    add(Array.from(event.target.files ?? []))
    // Choosing the same files again is a change, too.
    event.target.value = ''
  }

  if (fromLibrary && projectId) {
    return (
      <ImportFromLibrary
        projectId={projectId}
        onBack={() => setFromLibrary(false)}
        onClose={onClose}
        onAdded={() => onAdded?.()}
      />
    )
  }

  if (card) {
    return (
      <ImportFromCard
        card={card}
        projectId={projectId}
        projectName={projectName}
        onBack={() => setCard(null)}
        onClose={onClose}
      />
    )
  }

  const readCard = () => {
    setCardError(null)
    setReadingCard(true)
    chooseCard()
      .then(setCard, (error: Error) => setCardError(error.message))
      .finally(() => setReadingCard(false))
  }

  const chooseFiles = () => filesRef.current?.click()
  const chooseFolder = () => folderRef.current?.click()
  const source =
    'flex min-h-20 w-full flex-col justify-center gap-1 rounded-2xl border border-[var(--border,#E1D3B9)] px-4 py-3 text-left hover:border-[var(--text,#1F1E1B)]'

  return createPortal(
    <div
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        const failed: string[] = []
        void droppedFiles(event.dataTransfer, (path) => failed.push(path)).then((files) =>
          add(files, failed)
        )
      }}
    >
      <ModalShell
        title="Import photos"
        onClose={onClose}
        footerLeft={
          photos.length ? (
            <button type="button" onClick={clear} className={quiet}>
              Back
            </button>
          ) : null
        }
        footerRight={
          photos.length ? (
            <button
              type="button"
              disabled={!chosen.length}
              onClick={() => onFiles(chosen.map(({ file }) => file))}
              className={primary}
            >
              Import {mediaLabel(chosen.map(({ file }) => file.name))}
            </button>
          ) : (
            <button type="button" onClick={onClose} className={quiet}>
              Cancel
            </button>
          )
        }
      >
        {photos.length ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-x-3 text-[13px]">
              <p className="flex-1 whitespace-nowrap text-[var(--text-muted,#6B645B)]">
                {photos.length === chosen.length
                  ? mediaLabel(photos.map(({ file }) => file.name))
                  : `${chosen.length} of ${photos.length}`}{' '}
                · {formatBytes(size)}
              </p>
              <button
                type="button"
                onClick={folders.some(({ path }) => path) ? chooseFolder : chooseFiles}
                className="h-control px-1 font-semibold"
              >
                Add more
              </button>
              {photos.length > 1 ? (
                <button
                  type="button"
                  aria-label={chosen.length ? 'Select none' : 'Select all'}
                  onClick={() =>
                    setPhotos(photos.map((photo) => ({ ...photo, selected: !chosen.length })))
                  }
                  className="h-11 px-1 font-semibold"
                >
                  {chosen.length ? 'None' : 'All'}
                </button>
              ) : null}
            </div>
            {folders.length > 1 ? (
              <ul aria-label="Folders" className="rounded-card border border-border">
                {folders.map((folder) => (
                  <FolderRow
                    key={folder.path}
                    folder={folder}
                    onToggle={toggle}
                    onSelect={(selected) => {
                      const keys = new Set(folder.photos.map(({ key }) => key))
                      setPhotos((all) =>
                        all.map((photo) => (keys.has(photo.key) ? { ...photo, selected } : photo))
                      )
                    }}
                  />
                ))}
              </ul>
            ) : (
              <div className={tiles}>
                {photos.map((photo) => (
                  <PhotoTile key={photo.key} photo={photo} onToggle={() => toggle(photo)} />
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="grid gap-3 short:grid-cols-2 sm:grid-cols-2">
            <button type="button" onClick={chooseFiles} className={source}>
              <span className="text-[15px] font-semibold">From this device</span>
              <span className="text-[13px] text-[var(--text-muted,#6B645B)]">
                Choose photos and videos to upload
              </span>
            </button>
            {touch ? null : (
              <button type="button" onClick={chooseFolder} className={source}>
                <span className="text-subhead">A whole folder</span>
                <span className="text-footnote text-text-muted">
                  With all folders in it, such as a year with its months
                </span>
              </button>
            )}
            {hasPlugin('ArcivaCard') ? (
              <button type="button" onClick={readCard} disabled={readingCard} className={source}>
                <span className="text-subhead">Memory card or drive</span>
                <span className="text-footnote text-text-muted">
                  {readingCard ? 'Looking for photos…' : 'Connect it, and choose its folder DCIM'}
                </span>
              </button>
            ) : null}
            {projectId ? (
              <button type="button" onClick={() => setFromLibrary(true)} className={source}>
                <span className="text-subhead">From the library</span>
                <span className="text-footnote text-text-muted">
                  Photos that are already in Arciva
                </span>
              </button>
            ) : null}
            {touch ? null : (
              <div className="col-span-full flex min-h-32 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[var(--border,#E1D3B9)] text-[13px] text-[var(--text-muted,#6B645B)]">
                Drop photos, videos or folders here
              </div>
            )}
          </div>
        )}
        {cardError ? (
          <p role="alert" className="field-error mt-3">
            {cardError}
          </p>
        ) : null}
        {leftOut ? (
          <p role="status" className="mt-3 text-[13px] text-[var(--text-muted,#6B645B)]">
            {leftOut === 1
              ? '1 file is no photo or video and was'
              : `${leftOut} files are no photos or videos and were`}{' '}
            left out.
          </p>
        ) : null}
        {unreadable.length ? (
          <p role="alert" className="mt-3 break-words text-footnote text-danger">
            Could not be read: {unreadable.slice(0, 3).join(', ')}
            {unreadable.length > 3 ? ` and ${unreadable.length - 3} more` : ''}
          </p>
        ) : null}
      </ModalShell>
      {dragging ? (
        <div className="pointer-events-none fixed inset-4 z-[73] flex items-center justify-center rounded-2xl border-2 border-dashed border-[var(--primary,#A56A4A)] bg-[var(--surface-subtle,#FBF7EF)] text-lg font-semibold text-[var(--text,#1F1E1B)]">
          Drop to add the photos
        </div>
      ) : null}
      <input
        ref={filesRef}
        type="file"
        multiple
        hidden
        accept={photoFiles()}
        aria-label="Photos to import"
        onChange={pick}
      />
      <input
        ref={(input) => {
          folderRef.current = input
          input?.setAttribute('webkitdirectory', '')
        }}
        type="file"
        multiple
        hidden
        aria-label="Folder to import"
        onChange={pick}
      />
    </div>,
    document.body
  )
}
