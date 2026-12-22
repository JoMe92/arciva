import React, { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AppHeader, BottomNav } from '../components/AppNav'
import ImageHubBrowser from '../features/hub/ImageHubBrowser'
import { ImportIcon } from '../features/workspace/components/icons'
import { getAsset } from '../shared/api/assets'
import { initDirectUpload, putUpload, completeUpload } from '../shared/api/uploads'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'

const FIRST_CHECK_MS = 1500
const SLOWEST_CHECK_MS = 15000
/** Status requests per check. The worker takes photos in this order. */
const CHECK_COUNT = 10
const UNFINISHED = new Set(['UPLOADING', 'QUEUED', 'PROCESSING'])

/** The photo is ready, failed, or was merged with an existing one. */
async function isProcessed(assetId: string): Promise<boolean> {
  try {
    return !UNFINISHED.has((await getAsset(assetId)).status)
  } catch (error) {
    // Merged photos are gone. Any other failure says nothing about the photo.
    return (error as { status?: number }).status === 404
  }
}

type Upload = { done: number; total: number; failed: string[] }

/** All photos of the user, independent of projects. */
export default function Library() {
  const { compact } = useCompactLayout()
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [upload, setUpload] = useState<Upload | null>(null)
  const [dragActive, setDragActive] = useState(false)
  // Photos the server still works on. They appear in the library afterwards.
  const waitingRef = useRef<string[]>([])
  const [waiting, setWaiting] = useState(false)
  const uploading = upload !== null && upload.done < upload.total

  useEffect(() => {
    if (!waiting) return
    let timer: number
    let active = true
    let delay = FIRST_CHECK_MS
    const check = async () => {
      const ids = waitingRef.current.slice(0, CHECK_COUNT)
      const results = await Promise.all(ids.map(isProcessed))
      if (!active) return
      const finished = new Set(ids.filter((_, index) => results[index]))
      if (finished.size) {
        waitingRef.current = waitingRef.current.filter((id) => !finished.has(id))
        void queryClient.invalidateQueries({
          predicate: ({ queryKey }) => String(queryKey[0]).startsWith('imagehub-'),
        })
      }
      if (!waitingRef.current.length) {
        setWaiting(false)
        return
      }
      delay = finished.size ? FIRST_CHECK_MS : Math.min(SLOWEST_CHECK_MS, delay * 1.5)
      timer = window.setTimeout(check, delay)
    }
    timer = window.setTimeout(check, delay)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [queryClient, waiting])

  const processFiles = async (files: File[]) => {
    if (!files.length || uploading) return
    let progress: Upload = { done: 0, total: files.length, failed: [] }
    setUpload(progress)
    for (const [index, file] of files.entries()) {
      try {
        const init = await initDirectUpload({
          filename: file.name,
          sizeBytes: file.size,
          mimeType: file.type || 'application/octet-stream',
        })
        await putUpload(init.assetId, file, init.uploadToken)
        await completeUpload(init.assetId, init.uploadToken, {})
        waitingRef.current.push(init.assetId)
        setWaiting(true)
      } catch (err) {
        console.error(`Failed to upload ${file.name}:`, err)
        progress = { ...progress, failed: [...progress.failed, file.name] }
      }
      progress = { ...progress, done: index + 1 }
      setUpload(progress)
    }

    if (!progress.failed.length) {
      // By then another import may be running, which keeps its own progress.
      setTimeout(() => setUpload((current) => (current === progress ? null : current)), 1500)
    }
  }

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
        void processFiles(Array.from(event.dataTransfer.files))
      }}
    >
      <AppHeader title="Library">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          aria-label="Import photos"
          title="Import photos"
          className={
            compact
              ? 'icon-button'
              : 'inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--primary,#A56A4A)] px-4 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)] disabled:opacity-50'
          }
        >
          <ImportIcon className={compact ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
          {compact ? null : 'Import'}
        </button>
      </AppHeader>

      <main className="safe-x relative flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col px-3 pt-3 lg:px-6 lg:pb-4 lg:pt-4">
          <ImageHubBrowser mode="page" />
        </div>
        {dragActive ? (
          <div className="pointer-events-none absolute inset-4 z-50 flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-[var(--primary,#A56A4A)] bg-[var(--surface-subtle,#FBF7EF)] text-lg font-semibold">
            <ImportIcon className="h-12 w-12" aria-hidden="true" />
            Drop photos to import them
          </div>
        ) : null}
      </main>
      {compact ? <BottomNav /> : null}

      {upload ? (
        <div
          role="status"
          className="fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-sm rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] p-4 text-sm shadow-xl lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-80"
        >
          <div className="mb-2 flex items-center justify-between font-semibold">
            <span>{uploading ? 'Importing photos…' : 'Import finished'}</span>
            <span className="text-xs text-[var(--text-muted,#6B645B)]">
              {upload.done} / {upload.total}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--sand-100,#F3EBDD)]">
            <div
              className="h-full bg-[var(--primary,#A56A4A)] transition-all"
              style={{ width: `${(upload.done / upload.total) * 100}%` }}
            />
          </div>
          {upload.failed.length ? (
            <div className="mt-3 flex items-end justify-between gap-3">
              <p className="min-w-0 break-words text-xs">
                Not imported: {upload.failed.slice(0, 3).join(', ')}
                {upload.failed.length > 3 ? ` and ${upload.failed.length - 3} more` : ''}
              </p>
              {uploading ? null : (
                <button
                  type="button"
                  onClick={() => setUpload(null)}
                  className="h-11 flex-shrink-0 px-2 font-semibold underline"
                >
                  Close
                </button>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        aria-label="Photos to import"
        className="hidden"
        onChange={(event) => {
          void processFiles(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
    </div>
  )
}
