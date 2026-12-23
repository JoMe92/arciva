import React, { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import ImageHubBrowser from '../features/hub/ImageHubBrowser'
import { startImport } from '../features/hub/importPhotos'
import ImportDialog from '../features/workspace/components/ImportDialog'
import { ImportIcon } from '../features/workspace/components/icons'
import SimilarIcon from '../shared/icons/SimilarIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { droppedFiles } from '../shared/droppedFiles'
import { isMediaFile, isTouchDevice, photoFiles } from '../shared/photoFiles'

/** All photos of the user, independent of projects. */
export default function Library() {
  const { compact } = useCompactLayout()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [picking, setPicking] = useState(false)
  const [dragActive, setDragActive] = useState(false)

  const [importing, setImporting] = useState(false)
  const importFiles = (files: File[]) => startImport(files.filter(isMediaFile), queryClient)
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
        void droppedFiles(event.dataTransfer).then(importFiles)
      }}
    >
      <AppHeader
        title="Library"
        menuItems={[
          {
            key: 'similar',
            label: 'Similar photos',
            icon: <SimilarIcon className="h-5 w-5" />,
            onSelect: () => navigate('/similar'),
          },
          {
            key: 'trash',
            label: 'Trash',
            icon: <TrashIcon className="h-5 w-5" />,
            onSelect: () => navigate('/trash'),
          },
        ]}
      >
        {compact ? null : (
          <Link
            to="/similar"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border,#E1D3B9)] px-4 text-[13px] font-medium hover:border-[var(--text-muted,#6B645B)]"
          >
            <SimilarIcon className="h-4 w-4" />
            Similar photos
          </Link>
        )}
        {compact ? null : (
          <Link
            to="/trash"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border,#E1D3B9)] px-4 text-[13px] font-medium hover:border-[var(--text-muted,#6B645B)]"
          >
            <TrashIcon className="h-4 w-4" />
            Trash
          </Link>
        )}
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
        <div className="flex min-h-0 flex-1 flex-col px-3 pt-3 lg:px-6 lg:pb-4 lg:pt-4">
          <ImageHubBrowser mode="page" onPickingChanged={setPicking} onImport={askForFiles} />
        </div>
        {dragActive ? (
          <div className="pointer-events-none absolute inset-4 z-50 flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-[var(--primary,#A56A4A)] bg-[var(--surface-subtle,#FBF7EF)] text-lg font-semibold">
            <ImportIcon className="h-12 w-12" aria-hidden="true" />
            Drop photos to import them
          </div>
        ) : null}
      </main>
      {compact && !picking ? <BottomNav /> : null}

      {importing ? (
        <ImportDialog
          onClose={() => setImporting(false)}
          onFiles={(files) => {
            importFiles(files)
            setImporting(false)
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
