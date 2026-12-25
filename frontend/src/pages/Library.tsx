import React, { useCallback, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import NoticeBar from '../components/NoticeBar'
import ImageHubBrowser from '../features/hub/ImageHubBrowser'
import { startImport } from '../features/hub/importPhotos'
import ImportDialog from '../features/workspace/components/ImportDialog'
import { ImportIcon } from '../features/workspace/components/icons'
import CollageIcon from '../shared/icons/CollageIcon'
import LinkIcon from '../shared/icons/LinkIcon'
import MapIcon from '../shared/icons/MapIcon'
import PeopleIcon from '../shared/icons/PeopleIcon'
import SimilarIcon from '../shared/icons/SimilarIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { useNarrowPage, useRoomBesideAgent } from '../features/agent/agentSize'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { takeDropped, type Dropped } from '../shared/droppedFiles'
import { isMediaFile, isTouchDevice, photoFiles } from '../shared/photoFiles'

/** Pages that belong to the library. */
const LINKS = [
  { to: '/map', label: 'Map', Icon: MapIcon },
  { to: '/creations', label: 'Collages', Icon: CollageIcon },
  { to: '/galleries', label: 'Shared galleries', Icon: LinkIcon },
  { to: '/people', label: 'People and things', Icon: PeopleIcon },
  { to: '/similar', label: 'Similar photos', Icon: SimilarIcon },
  { to: '/trash', label: 'Trash', Icon: TrashIcon },
]

const NOTHING_FOUND = { message: 'There are no photos or videos in what you chose.' }

/** All photos of the user, independent of projects. */
export default function Library() {
  const { compact } = useCompactLayout()
  const narrow = useNarrowPage()
  const room = useRoomBesideAgent()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [picking, setPicking] = useState(false)
  const [dragActive, setDragActive] = useState(false)

  const [nothingFound, setNothingFound] = useState(false)
  const importFiles = (files: File[]) => {
    const photos = files.filter(isMediaFile)
    setNothingFound(files.length > 0 && !photos.length)
    startImport(photos, queryClient)
  }

  const closeNotice = useCallback(() => setNothingFound(false), [])
  const [importing, setImporting] = useState(false)
  const [dropped, setDropped] = useState<Dropped>()
  const closeImport = () => {
    setImporting(false)
    setDropped(undefined)
  }
  // Phones have a gallery instead of folders, which needs no question first.
  const askForFiles = () => (isTouchDevice() ? fileInputRef.current?.click() : setImporting(true))

  return (
    <div
      className="app-screen flex flex-col bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragActive(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragActive(false)
        const taken = takeDropped(event.dataTransfer)
        // Reading a folder can take a while, and not all of it may be wanted.
        if (taken.hasFolder) {
          setDropped(taken)
          setImporting(true)
        } else importFiles(taken.files)
      }}
    >
      <AppHeader
        title="Library"
        menuItems={LINKS.map(({ to, label, Icon }) => ({
          key: to,
          label,
          icon: <Icon className="h-5 w-5" />,
          onSelect: () => navigate(to),
        }))}
      >
        {compact || narrow
          ? null
          : LINKS.map(({ to, label, Icon }) => (
              <Link
                key={to}
                to={to}
                aria-label={label}
                title={label}
                className="inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full border border-border text-[13px] font-medium hover:border-text-muted min-[1440px]:px-4 max-[1560px]:group-has-[[data-progress]]/header:px-0"
              >
                <Icon className="h-4 w-4" />
                {/* Narrower windows have no room for the names, least of all during an import. */}
                <span
                  className={
                    room !== null && room < 1560
                      ? 'hidden'
                      : 'max-[1440px]:hidden max-[1560px]:group-has-[[data-progress]]/header:hidden'
                  }
                >
                  {label}
                </span>
              </Link>
            ))}
        <button
          type="button"
          onClick={askForFiles}
          aria-label="Import photos"
          title="Import photos"
          className={
            compact
              ? 'icon-button'
              : 'inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--primary,#A56A4A)] px-4 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)]'
          }
        >
          <ImportIcon className={compact ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
          {compact ? null : 'Import'}
        </button>
      </AppHeader>

      <main className="safe-x relative flex min-h-0 flex-1 flex-col">
        {compact ? null : <h1 className="sr-only">Library</h1>}
        <div className="flex min-h-0 flex-1 flex-col px-3 pt-3 lg:px-6 lg:pb-4 lg:pt-4">
          <ImageHubBrowser
            // A photo in the library can ask for those that look like it.
            key={(location.state as { alike?: string[] } | null)?.alike ? location.key : 'library'}
            mode="page"
            onPickingChanged={setPicking}
            onImport={askForFiles}
          />
        </div>
        {dragActive ? (
          <div className="pointer-events-none absolute inset-4 z-50 flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-[var(--primary,#A56A4A)] bg-[var(--surface-subtle,#FBF7EF)] text-lg font-semibold">
            <ImportIcon className="h-12 w-12" aria-hidden="true" />
            Drop photos to import them
          </div>
        ) : null}
      </main>
      {compact && !picking ? <BottomNav /> : null}
      {nothingFound ? <NoticeBar notice={NOTHING_FOUND} onClose={closeNotice} /> : null}

      {importing ? (
        <ImportDialog
          dropped={dropped}
          onClose={closeImport}
          onFiles={(files) => {
            importFiles(files)
            closeImport()
          }}
        />
      ) : null}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={photoFiles()}
        aria-label="Photos to import"
        className="hidden"
        onChange={(event) => {
          importFiles(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
    </div>
  )
}
