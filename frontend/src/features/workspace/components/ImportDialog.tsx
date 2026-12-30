import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ActionList, { type ListedAction } from '../../../components/ActionList'
import ModalShell from '../../../components/modals/ModalShell'
import { canDo } from '../../../shared/library'
import {
  canReadFolders,
  folderOf,
  pathOf,
  pickFolder,
  readDropped,
  readFolder,
  readWindowFolder,
  takeDropped,
  type Dropped,
  type ReadOptions,
} from '../../../shared/droppedFiles'
import {
  extensionOf,
  isMediaFile,
  isTouchDevice,
  isVideoFile,
  mediaLabel,
  photoFiles,
} from '../../../shared/photoFiles'
import { chooseCard, type Card } from '../../../shared/card'
import { formatNumber } from '../../../shared/format'
import CardIcon from '../../../shared/icons/CardIcon'
import LibraryIcon from '../../../shared/icons/LibraryIcon'
import PhotosIcon from '../../../shared/icons/PhotosIcon'
import WarningIcon from '../../../shared/icons/WarningIcon'
import { hasPlugin } from '../../../shared/native'
import { chooseWindowFolder, urlOf } from '../../../shared/windowFolder'
import { isInWindow } from '../../../shared/windowKey'
import { formatBytes } from '../photoFacts'
import ImportFromCard from './ImportFromCard'
import ImportFromLibrary from './ImportFromLibrary'
import ReadingFiles, { type Reading } from './ReadingFiles'
import { CheckIcon, ChevronRightIcon, FolderIcon, ImportIcon } from './icons'
import { useMutation } from '@tanstack/react-query'
import { pickForBackup } from '../../../shared/backup'
import { countPhotos } from '../../../shared/countPhotos'
import { useBackup } from '../../phone/useBackup'
import { count, t } from '../../../shared/i18n'
import { LOCALE } from '../../../shared/language'

type ChosenPhoto = { key: string; file: File; selected: boolean }

export type ImportDialogProps = {
  /** Without one, the photos go into the library only. */
  projectId?: string
  projectName?: string
  /** Folders that were dropped on the page, to begin with. */
  dropped?: Dropped
  onClose: () => void
  /** Photos of this device to upload. */
  onFiles: (files: File[]) => void
  /** Photos of the library were added to the project. */
  onAdded?: () => void
}

const keyOf = (file: File) => [pathOf(file), file.size, file.lastModified].join('/')

function PhotoTile({ photo, onToggle }: { photo: ChosenPhoto; onToggle: () => void }) {
  // Not every browser can show every format that can be imported.
  const { file, selected } = photo
  const [failed, setFailed] = useState(() => isVideoFile(file.name))
  // Only for photos that are shown: a folder can have tens of thousands.
  const showFile = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image) return
      const known = urlOf(file)
      if (known) {
        image.src = known
        return
      }
      const url = URL.createObjectURL(file)
      image.src = url
      return () => URL.revokeObjectURL(url)
    },
    [file]
  )
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={file.name}
      title={file.name}
      onClick={onToggle}
      className={`choice-tile relative aspect-square bg-surface-muted [content-visibility:auto] ${selected ? '' : 'opacity-45'}`}
    >
      {failed ? (
        <span className="flex h-full flex-col items-center justify-center gap-1 px-2 text-xs">
          <span className="font-semibold uppercase">{extensionOf(file.name)}</span>
          <span className="w-full truncate text-center text-[11px] text-text-muted">
            {file.name}
          </span>
        </span>
      ) : (
        <img
          ref={showFile}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
      <span
        aria-hidden="true"
        className={`absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white shadow ${selected ? 'bg-primary text-primary-contrast' : 'bg-black/20'}`}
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

const SHOWN_AT_ONCE = 120

/** Each tile loads a whole photo, so the browser would stand still with thousands of them. */
function PhotoTiles({
  photos,
  onToggle,
}: {
  photos: ChosenPhoto[]
  onToggle: (photo: ChosenPhoto) => void
}) {
  const [shown, setShown] = useState(SHOWN_AT_ONCE)
  const hidden = photos.length - shown
  return (
    <>
      <div className={tiles}>
        {photos.slice(0, shown).map((photo) => (
          <PhotoTile key={photo.key} photo={photo} onToggle={() => onToggle(photo)} />
        ))}
      </div>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setShown(shown + 2 * SHOWN_AT_ONCE)}
          className="btn btn--plain mt-2 w-full"
        >
          {t('Show more ({hidden} left)', { hidden: hidden.toLocaleString(LOCALE) })}
        </button>
      ) : null}
    </>
  )
}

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
  const name = path || t('Without a folder')
  const label = mediaLabel(photos.map(({ file }) => file.name))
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
              {chosen && chosen < photos.length
                ? t('{value} of {value2}', { value: chosen, value2: label })
                : label}
            </span>
          </span>
        </label>
        <button
          type="button"
          aria-expanded={open}
          aria-label={t('Photos in {name}', { name })}
          title={t('Photos in {name}', { name })}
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
        <div className="px-3 pb-3">
          <PhotoTiles photos={photos} onToggle={onToggle} />
        </div>
      ) : null}
    </li>
  )
}

function UnreadableFiles({ paths }: { paths: string[] }) {
  const [shown, setShown] = useState(3)
  const hidden = paths.length - shown
  return (
    <div className="message message--warning mb-3 space-y-2">
      <div role="alert" className="flex items-start gap-2">
        <WarningIcon className="h-5 w-5 shrink-0" />
        <div className="min-w-0 break-words">
          <p>{t('Could not be read: {value}', { value: paths.slice(0, shown).join(', ') })}</p>
          <p>{t('Check that you can open these files or folders, then choose them again.')}</p>
        </div>
      </div>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setShown(shown + SHOWN_AT_ONCE)}
          className="btn btn--plain w-full"
        >
          {t('Show more names ({hidden} left)', { hidden: formatNumber(hidden) })}
        </button>
      ) : null}
    </div>
  )
}

/** Brings photos of this device or of the library into the project. */
export default function ImportDialog({
  projectId,
  projectName,
  dropped,
  onClose,
  onFiles,
  onAdded,
}: ImportDialogProps) {
  // Without a server, photos only come from there or from a memory card.
  const isOnlySource = !canDo('import') && !hasPlugin('ArcivaCard')
  const [fromLibrary, setFromLibrary] = useState(isOnlySource)
  const { data: backup } = useBackup(Boolean(projectId))
  // An app that knows rules has a queue for picked files. Before, the app had to stay open.
  const byBackup = Boolean(projectId && backup?.rules)
  // Not `backup.mobileData`: that is also true if only the rule of another project allows it.
  const mobileData =
    backup?.rules?.find(({ project }) => project === projectId)?.mobileData ?? false
  const pickInApp = useMutation({
    mutationFn: () =>
      // Without a title, the app does not create the project again if somebody has deleted it.
      pickForBackup({ project: projectId!, title: null, mobileData }),
  })
  const [card, setCard] = useState<Card | null>(null)
  const [cardError, setCardError] = useState<string | null>(null)
  const [readingCard, setReadingCard] = useState(false)
  const [photos, setPhotos] = useState<ChosenPhoto[]>([])
  const [leftOut, setLeftOut] = useState(0)
  const [unreadable, setUnreadable] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const filesRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const [touch] = useState(isTouchDevice)
  const [reading, setReading] = useState<Reading | null>(() =>
    dropped ? { by: 'page', found: 0, folder: '' } : null
  )
  const [folderHint, setFolderHint] = useState<string | null>(null)
  const readingRef = useRef<AbortController | null>(null)

  const chosen = useMemo(() => photos.filter((photo) => photo.selected), [photos])
  const size = useMemo(() => chosen.reduce((sum, { file }) => sum + file.size, 0), [chosen])

  const folders = useMemo(() => groupByFolder(photos), [photos])
  const toggle = (photo: ChosenPhoto) =>
    setPhotos((all) =>
      all.map((other) =>
        other.key === photo.key ? { ...other, selected: !other.selected } : other
      )
    )

  const add = useCallback((files: File[], failed: string[] = [], visited?: Set<string>) => {
    // Adding another folder keeps earlier warnings until those paths can be read.
    setUnreadable((before) => {
      if (!before.length) return failed
      const missing = new Set(before)
      visited?.forEach((path) => missing.delete(path))
      for (const file of files) missing.delete(pathOf(file))
      for (const path of failed) missing.add(path)
      return [...missing]
    })
    if (!files.length) return
    const usable = files.filter(isMediaFile)
    setLeftOut(files.length - usable.length)
    setPhotos((before) => {
      const known = new Set(before.map((photo) => photo.key))
      const added: ChosenPhoto[] = []
      for (const file of usable) {
        const key = keyOf(file)
        if (known.has(key)) continue
        known.add(key)
        added.push({ key, file, selected: true })
      }
      return [...before, ...added]
    })
  }, [])

  /** Reads folders, and shows how far it is. */
  const read = useCallback(
    async (readFiles: (options: ReadOptions) => Promise<File[]>) => {
      readingRef.current?.abort()
      const control = new AbortController()
      readingRef.current = control
      const failed: string[] = []
      const visited = new Set<string>()
      let shownAt = 0
      try {
        const files = await readFiles({
          signal: control.signal,
          onUnreadable: (path) => failed.push(path),
          onProgress: (found, folder) => {
            visited.add(folder)
            const now = performance.now()
            if (now - shownAt < 100 || control.signal.aborted) return
            shownAt = now
            setReading({ by: 'page', found, folder })
          },
        })
        if (control.signal.aborted) return
        add(files, failed, visited)
        if (!failed.length && !files.some(isMediaFile))
          setFolderHint(t('There are no photos or videos in what you chose.'))
      } catch (error) {
        if (control.signal.aborted) return
        console.error(error)
        setFolderHint(t('The folder could not be read. Drop it here instead.'))
      }
      setReading(null)
    },
    [add]
  )

  useEffect(() => {
    let closed = false
    void Promise.resolve(dropped).then((taken) => {
      if (taken && !closed) void read((options) => readDropped(taken, options))
    })
    return () => {
      closed = true
      readingRef.current?.abort()
    }
  }, [dropped, read])

  const stopReading = () => {
    readingRef.current?.abort()
    setReading(null)
  }

  const clear = () => {
    setPhotos([])
    setLeftOut(0)
    setUnreadable([])
  }

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    setReading(null)
    setFolderHint(null)
    add(Array.from(event.target.files ?? []))
    // Choosing the same files again is a change, too.
    event.target.value = ''
  }

  const prepareFolderInput = useCallback((input: HTMLInputElement | null) => {
    folderRef.current = input
    if (!input) return
    input.setAttribute('webkitdirectory', '')
    const cancelled = () => setReading(null)
    input.addEventListener('cancel', cancelled)
    return () => input.removeEventListener('cancel', cancelled)
  }, [])

  if (fromLibrary && projectId) {
    return (
      <ImportFromLibrary
        projectId={projectId}
        onBack={isOnlySource ? undefined : () => setFromLibrary(false)}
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
  /** Shows what is waited for. Tells whether somebody cancelled it in the meantime. */
  const wait = (next: Reading) => {
    readingRef.current?.abort()
    const control = new AbortController()
    readingRef.current = control
    setReading(next)
    return () => control.signal.aborted
  }
  const chooseInWindow = async () => {
    const isCancelled = wait({ by: 'window' })
    try {
      const folder = await chooseWindowFolder()
      if (isCancelled()) return
      if (!folder) {
        setReading(null)
        return
      }
      setReading({ by: 'page', found: 0, folder: folder.name })
      await read((options) => readWindowFolder(folder, options))
    } catch (error) {
      if (isCancelled()) return
      setReading(null)
      setFolderHint((error as Error).message)
    }
  }
  const chooseFolder = async () => {
    setFolderHint(null)
    if (isInWindow()) {
      await chooseInWindow()
      return
    }
    if (!canReadFolders()) {
      folderRef.current?.click()
      // From here on, the browser tells nothing until it has read every file.
      setReading({ by: 'browser' })
      return
    }
    const isCancelled = wait({ by: 'question' })
    try {
      const folder = await pickFolder()
      if (isCancelled()) return
      if (!folder) {
        setReading(null)
        // Some browsers also say so when they do not hand over a chosen folder.
        setFolderHint(t('No folder was opened. If you chose one, drop it here instead.'))
        return
      }
      setReading({ by: 'page', found: 0, folder: folder.name })
      await read((options) => readFolder(folder, options))
    } catch (error) {
      if (isCancelled()) return
      console.error(error)
      setReading(null)
      setFolderHint(t('The browser cannot open this folder. Drop it here instead.'))
    }
  }
  const sources: ListedAction[] = []
  if (canDo('import'))
    sources.push({
      key: 'device',
      icon: <PhotosIcon />,
      title: t('From this device'),
      hint: byBackup
        ? t('Choose photos and videos. They are sent also while the app is closed')
        : t('Choose photos and videos to upload'),
      disabled: pickInApp.isPending,
    })
  if (!touch && canDo('import'))
    sources.push({
      key: 'folder',
      icon: <FolderIcon />,
      title: t('A whole folder'),
      hint:
        canReadFolders() && !isInWindow()
          ? t(
              'With all folders in it. The browser then asks whether this page may view the files, as Arciva looks for the photos in them.'
            )
          : t('With all folders in it, such as a year with its months'),
    })
  if (hasPlugin('ArcivaCard'))
    sources.push({
      key: 'card',
      icon: <CardIcon />,
      title: t('Memory card or drive'),
      hint: readingCard ? t('Looking for photos…') : t('Connect it, and choose its folder DCIM'),
      disabled: readingCard,
    })
  if (projectId)
    sources.push({
      key: 'library',
      icon: <LibraryIcon />,
      title: t('From the library'),
      hint: t('Photos that are already in Arciva'),
    })
  const openSource = (key: string) => {
    if (key === 'device') {
      if (byBackup) pickInApp.mutate()
      else chooseFiles()
    } else if (key === 'folder') void chooseFolder()
    else if (key === 'card') readCard()
    else setFromLibrary(true)
  }
  const atStart = !reading && !photos.length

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
        setFolderHint(null)
        const taken = takeDropped(event.dataTransfer)
        if (taken.hasFolder) setReading({ by: 'page', found: 0, folder: '' })
        void read((options) => readDropped(taken, options))
      }}
    >
      <ModalShell
        title={
          projectId
            ? projectName
              ? t('Import photos into “{project}”', { project: projectName })
              : t('Import photos into this project')
            : t('Import photos into the library')
        }
        steady={!touch}
        onClose={onClose}
        footerLeft={
          reading ? null : photos.length ? (
            <button type="button" onClick={clear} className="btn btn--secondary">
              {t('Back')}
            </button>
          ) : null
        }
        footerRight={
          reading ? (
            <button type="button" onClick={stopReading} className="btn btn--secondary">
              {t('Cancel')}
            </button>
          ) : photos.length ? (
            <button
              type="button"
              disabled={!chosen.length}
              onClick={() => onFiles(chosen.map(({ file }) => file))}
              className="btn btn--primary"
            >
              {t('Import {value}', { value: mediaLabel(chosen.map(({ file }) => file.name)) })}
            </button>
          ) : (
            <button type="button" onClick={onClose} className="btn btn--secondary">
              {t('Cancel')}
            </button>
          )
        }
      >
        {unreadable.length && !reading ? <UnreadableFiles paths={unreadable} /> : null}
        {reading ? (
          <ReadingFiles reading={reading} />
        ) : photos.length ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-x-3 text-footnote">
              <p className="flex-1 whitespace-nowrap text-text-muted">
                {photos.length === chosen.length
                  ? mediaLabel(photos.map(({ file }) => file.name))
                  : t('{value} of {value2}', {
                      value: chosen.length.toLocaleString(LOCALE),
                      value2: photos.length.toLocaleString(LOCALE),
                    })}{' '}
                · {formatBytes(size)}
              </p>
              <button
                type="button"
                onClick={() =>
                  folders.some(({ path }) => path) ? void chooseFolder() : chooseFiles()
                }
                className="h-control px-1 font-semibold"
              >
                {t('Add more')}
              </button>
              {photos.length > 1 ? (
                <button
                  type="button"
                  aria-label={chosen.length ? t('Select none') : t('Select all')}
                  onClick={() =>
                    setPhotos(photos.map((photo) => ({ ...photo, selected: !chosen.length })))
                  }
                  className="h-11 px-1 font-semibold"
                >
                  {chosen.length ? t('None') : t('All')}
                </button>
              ) : null}
            </div>
            <p className="mb-3 text-footnote text-text-muted">
              {t('Keep Arciva open until all photos are imported.')}
            </p>
            {folders.length > 1 ? (
              <ul aria-label={t('Folders')} className="rounded-card border border-border">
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
              <PhotoTiles photos={photos} onToggle={toggle} />
            )}
          </>
        ) : (
          <div className="flex flex-1 flex-col gap-3">
            <ActionList
              label={t('Where the photos come from')}
              actions={sources}
              onSelect={openSource}
            />
            {touch || !canDo('import') ? null : (
              <div className="drop-area min-h-20 flex-1" data-over={dragging || undefined}>
                <ImportIcon aria-hidden="true" />
                {dragging ? t('Drop to add the photos') : t('Drop photos, videos or folders here')}
              </div>
            )}
          </div>
        )}
        {folderHint && !reading ? (
          <p role="status" className="message mt-3">
            {folderHint}
          </p>
        ) : null}
        {pickInApp.data?.files ? (
          <p role="status" className="message mt-3">
            {mobileData
              ? t('{files} on the way to this project. You can close the app.', {
                  files: countPhotos(pickInApp.data.files),
                })
              : t('{files} go to this project as soon as there is Wi-Fi. You can close the app.', {
                  files: countPhotos(pickInApp.data.files),
                })}
          </p>
        ) : null}
        {pickInApp.error ? (
          <p role="alert" className="field-error mt-3">
            {pickInApp.error.message}
          </p>
        ) : null}
        {cardError ? (
          <p role="alert" className="field-error mt-3">
            {cardError}
          </p>
        ) : null}
        {leftOut && !reading ? (
          <p role="status" className="mt-3 text-footnote text-text-muted">
            {count(
              leftOut,
              '1 file is no photo or video and was left out.',
              '{n} files are no photos or videos and were left out.'
            )}
          </p>
        ) : null}
      </ModalShell>
      {dragging && !atStart ? (
        <div data-over className="drop-area pointer-events-none fixed inset-4 z-(--layer-drop)">
          <ImportIcon aria-hidden="true" />
          {t('Drop to add the photos')}
        </div>
      ) : null}
      <input
        ref={filesRef}
        type="file"
        multiple
        hidden
        accept={photoFiles()}
        aria-label={t('Photos to import')}
        onChange={pick}
      />
      <input
        ref={prepareFolderInput}
        type="file"
        multiple
        hidden
        aria-label={t('Folder to import')}
        onChange={pick}
      />
    </div>,
    document.body
  )
}
