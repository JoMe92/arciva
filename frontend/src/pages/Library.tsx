import React, { useCallback, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import NoticeBar from '../components/NoticeBar'
import ImageHubBrowser from '../features/hub/ImageHubBrowser'
import { startImport } from '../features/hub/importPhotos'
import ImportDialog from '../features/workspace/components/ImportDialog'
import { ImportIcon } from '../features/workspace/components/icons'
import { useNarrowPage } from '../features/agent/agentSize'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { takeDropped, type Dropped } from '../shared/droppedFiles'
import { isMediaFile, isTouchDevice, photoFiles } from '../shared/photoFiles'
import { t } from '../shared/i18n'
import { canDo } from '../shared/library'
import { hasPlugin } from '../shared/native'

const NOTHING_FOUND = { message: t('There are no photos or videos in what you chose.') }

/** All photos of the user, independent of projects. */
export default function Library() {
  const canImport = canDo('import')
  const fromCard = !canImport && hasPlugin('ArcivaCard')
  const { compact } = useCompactLayout()
  const small = useNarrowPage() || compact
  const queryClient = useQueryClient()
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
  const askForFiles = () =>
    canImport && isTouchDevice() ? fileInputRef.current?.click() : setImporting(true)

  return (
    <div
      className="app-screen flex flex-col bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]"
      onDragOver={(event) => {
        if (!canImport || !event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragActive(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragActive(false)
        if (!canImport) return
        const taken = takeDropped(event.dataTransfer)
        // Reading a folder can take a while, and not all of it may be wanted.
        if (taken.hasFolder) {
          setDropped(taken)
          setImporting(true)
        } else importFiles(taken.files)
      }}
    >
      <AppHeader title={t('Library')}>
        {canImport || fromCard ? (
          <button
            type="button"
            onClick={askForFiles}
            aria-label={t('Import photos')}
            title={t('Import photos')}
            className={small ? 'icon-button' : 'btn btn--primary btn--compact'}
          >
            <ImportIcon className={small ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
            {small ? null : t('Import', undefined, 'do it')}
          </button>
        ) : null}
      </AppHeader>

      <main className="safe-x relative flex min-h-0 flex-1 flex-col">
        {compact ? null : <h1 className="sr-only">{t('Library')}</h1>}
        <div className="flex min-h-0 flex-1 flex-col px-3 pt-3 lg:px-6 lg:pb-4 lg:pt-4">
          <ImageHubBrowser
            // A photo in the library can ask for those that look like it.
            key={(location.state as { alike?: string[] } | null)?.alike ? location.key : 'library'}
            mode="page"
            onPickingChanged={setPicking}
            onImport={canImport ? askForFiles : undefined}
          />
        </div>
        {dragActive ? (
          <div className="pointer-events-none absolute inset-4 z-50 flex flex-col items-center justify-center gap-4 rounded-card border-2 border-dashed border-[var(--primary,#A56A4A)] bg-[var(--surface-subtle,#FBF7EF)] text-lg font-semibold">
            <ImportIcon className="h-12 w-12" aria-hidden="true" />
            {t('Drop photos to import them')}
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
        aria-label={t('Photos to import')}
        className="hidden"
        onChange={(event) => {
          importFiles(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
    </div>
  )
}
