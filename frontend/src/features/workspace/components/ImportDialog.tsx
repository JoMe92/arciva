import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../../components/modals/ModalShell'
import { droppedFiles } from '../../../shared/droppedFiles'
import { extensionOf, isPhotoFile, isTouchDevice, photoFiles } from '../../../shared/photoFiles'
import { countLabel } from '../../hub/utils'
import { formatBytes } from '../photoFacts'
import ImportFromLibrary from './ImportFromLibrary'
import { CheckIcon } from './icons'

type ChosenPhoto = { key: string; file: File; url: string; selected: boolean }

export type ImportDialogProps = {
  projectId: string
  onClose: () => void
  /** Photos of this device to upload. */
  onFiles: (files: File[]) => void
  /** Photos of the library were added to the project. */
  onAdded: () => void
}

const pill = 'h-11 rounded-full border px-5 text-[14px]'
const quiet = `${pill} border-[var(--border,#E1D3B9)]`
const primary = `${pill} border-transparent bg-[var(--primary,#A56A4A)] font-semibold text-[var(--primary-contrast,#FFFFFF)] disabled:opacity-50`

const keyOf = (file: File) =>
  [file.webkitRelativePath || file.name, file.size, file.lastModified].join('/')

function PhotoTile({ photo, onToggle }: { photo: ChosenPhoto; onToggle: () => void }) {
  // Not every browser can show every format that can be imported.
  const [failed, setFailed] = useState(false)
  const { file, url, selected } = photo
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

/** Brings photos of this device or of the library into the project. */
export default function ImportDialog({ projectId, onClose, onFiles, onAdded }: ImportDialogProps) {
  const [fromLibrary, setFromLibrary] = useState(false)
  const [photos, setPhotos] = useState<ChosenPhoto[]>([])
  const [leftOut, setLeftOut] = useState(0)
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

  const add = (files: File[]) => {
    if (!files.length) return
    const known = new Set(photos.map((photo) => photo.key))
    const usable = files.filter(isPhotoFile)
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
  }

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    add(Array.from(event.target.files ?? []))
    // Choosing the same files again is a change, too.
    event.target.value = ''
  }

  if (fromLibrary) {
    return (
      <ImportFromLibrary
        projectId={projectId}
        onBack={() => setFromLibrary(false)}
        onClose={onClose}
        onAdded={onAdded}
      />
    )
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
        void droppedFiles(event.dataTransfer).then(add)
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
              Import {countLabel(chosen.length)}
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
                  ? countLabel(photos.length)
                  : `${chosen.length} of ${photos.length}`}{' '}
                · {formatBytes(size)}
              </p>
              <button type="button" onClick={chooseFiles} className="h-11 px-1 font-semibold">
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
            <div className="grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-2">
              {photos.map((photo) => (
                <PhotoTile
                  key={photo.key}
                  photo={photo}
                  onToggle={() =>
                    setPhotos((all) =>
                      all.map((other) =>
                        other.key === photo.key ? { ...other, selected: !other.selected } : other
                      )
                    )
                  }
                />
              ))}
            </div>
          </>
        ) : (
          <div className="grid gap-3 short:grid-cols-2 sm:grid-cols-2">
            <button type="button" onClick={chooseFiles} className={source}>
              <span className="text-[15px] font-semibold">From this device</span>
              <span className="text-[13px] text-[var(--text-muted,#6B645B)]">
                Choose photos to upload
              </span>
            </button>
            <button type="button" onClick={() => setFromLibrary(true)} className={source}>
              <span className="text-[15px] font-semibold">From the library</span>
              <span className="text-[13px] text-[var(--text-muted,#6B645B)]">
                Photos that are already in Arciva
              </span>
            </button>
            {touch ? null : (
              <div className="col-span-full flex min-h-32 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[var(--border,#E1D3B9)] text-[13px] text-[var(--text-muted,#6B645B)]">
                <span>Drop photos or folders here, or</span>
                <button
                  type="button"
                  onClick={chooseFolder}
                  className="h-11 px-2 font-semibold text-[var(--text,#1F1E1B)] underline"
                >
                  choose a folder
                </button>
              </div>
            )}
          </div>
        )}
        {leftOut ? (
          <p role="status" className="mt-3 text-[13px] text-[var(--text-muted,#6B645B)]">
            {leftOut === 1
              ? '1 file is no photo and was'
              : `${leftOut} files are no photos and were`}{' '}
            left out.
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
