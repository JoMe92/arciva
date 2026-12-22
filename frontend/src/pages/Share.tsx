import React, { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import { importPhotos } from '../features/hub/importPhotos'
import {
  forgetSharedPhotos,
  loadSharedPhotos,
  type SharedPhoto,
} from '../features/hub/sharedPhotos'
import { countLabel } from '../features/hub/utils'
import { ChevronRightIcon } from '../features/workspace/components/icons'
import { withBase } from '../shared/api/base'
import { createProject, listProjects } from '../shared/api/projects'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'

const SHOWN_PHOTOS = 12

const rowClass =
  'flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left text-sm font-semibold hover:bg-[var(--surface-hover,#F4EBDD)]'

function PhotoStrip({ photos }: { photos: SharedPhoto[] }) {
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const created = photos.slice(0, SHOWN_PHOTOS).map(({ file }) => URL.createObjectURL(file))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrls(created)
    return () => created.forEach((url) => URL.revokeObjectURL(url))
  }, [photos])
  return (
    <div className="flex gap-1 overflow-x-auto" aria-hidden="true">
      {urls.map((url) => (
        <img
          key={url}
          src={url}
          alt=""
          decoding="async"
          className="h-24 w-24 flex-shrink-0 rounded-lg bg-[var(--sand-100,#F3EBDD)] object-cover"
        />
      ))}
      {photos.length > SHOWN_PHOTOS ? (
        <span className="flex h-24 w-24 flex-shrink-0 items-center justify-center rounded-lg bg-[var(--sand-100,#F3EBDD)] text-sm font-semibold">
          +{photos.length - SHOWN_PHOTOS}
        </span>
      ) : null}
    </div>
  )
}

/** Photos shared from another app: asks where they go and imports them. */
export default function Share() {
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [photos, setPhotos] = useState<SharedPhoto[] | null>(null)
  const [title, setTitle] = useState('')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadSharedPhotos()
      .then(setPhotos)
      .catch(() => setPhotos([]))
  }, [])

  const { data } = useQuery({ queryKey: ['projects'], queryFn: listProjects })
  const projects = useMemo(() => data?.filter((project) => !project.archived) ?? [], [data])

  const run = async (destination: () => Promise<string | undefined>) => {
    if (!photos?.length || progress) return
    setError(null)
    setProgress({ done: 0, total: photos.length })
    try {
      const projectId = await destination()
      const failed = new Set(
        await importPhotos(
          photos.map((photo) => photo.file),
          queryClient,
          { projectId, onProgress: (done) => setProgress({ done, total: photos.length }) }
        )
      )
      await forgetSharedPhotos(photos.filter((p) => !failed.has(p.file)).map((p) => p.key))
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      if (!failed.size) {
        navigate(projectId ? `/projects/${projectId}` : '/library', { replace: true })
        return
      }
      setPhotos(photos.filter((photo) => failed.has(photo.file)))
      setTitle('')
      setError(`${countLabel(failed.size)} could not be imported. Please try again.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The import failed. Please try again.')
    }
    setProgress(null)
  }

  const discard = async () => {
    await forgetSharedPhotos((photos ?? []).map((photo) => photo.key))
    navigate('/', { replace: true })
  }

  return (
    <div className="app-screen flex flex-col bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <AppHeader title="Import" />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
          {photos === null ? null : !photos.length ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted,#6B645B)]">
              There are no shared photos. Choose photos in the gallery of your phone and share them
              with Arciva.
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-lg font-semibold">Import {countLabel(photos.length)}</h1>
                {progress ? null : (
                  <button
                    type="button"
                    onClick={() => void discard()}
                    className="h-11 px-2 text-[13px] font-semibold"
                  >
                    Cancel
                  </button>
                )}
              </div>
              <PhotoStrip photos={photos} />
              {error ? (
                <p role="alert" className="text-sm text-[var(--danger,#C73A37)]">
                  {error}
                </p>
              ) : null}
              {progress ? (
                <div role="status" className="flex flex-col gap-2 text-sm font-semibold">
                  Importing {progress.done} of {progress.total}…
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--sand-100,#F3EBDD)]">
                    <div
                      className="h-full bg-[var(--primary,#A56A4A)] transition-all"
                      style={{ width: `${(progress.done / progress.total) * 100}%` }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <form
                    className="flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault()
                      const name = title.trim()
                      if (name) void run(async () => (await createProject({ title: name })).id)
                    }}
                  >
                    <input
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      aria-label="Name of a new project"
                      placeholder="New project"
                      className="h-11 min-w-0 flex-1 rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-4 text-base lg:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={!title.trim()}
                      className="h-11 rounded-full bg-[var(--primary,#A56A4A)] px-5 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)] disabled:opacity-45"
                    >
                      Create
                    </button>
                  </form>
                  <ul
                    aria-label="Destination"
                    className="divide-y divide-[var(--border,#E1D3B9)] overflow-hidden rounded-xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]"
                  >
                    <li>
                      <button
                        type="button"
                        onClick={() => void run(async () => undefined)}
                        className={rowClass}
                      >
                        <span className="flex-1">Only to the library</span>
                        <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                    {projects.map((project) => {
                      const cover = withBase(project.preview_images?.[0]?.thumb_url)
                      return (
                        <li key={project.id}>
                          <button
                            type="button"
                            onClick={() => void run(async () => project.id)}
                            className={rowClass}
                          >
                            {cover ? (
                              <img
                                src={cover}
                                alt=""
                                loading="lazy"
                                className="h-10 w-10 flex-shrink-0 rounded object-cover"
                              />
                            ) : (
                              <span className="h-10 w-10 flex-shrink-0 rounded bg-[var(--sand-100,#F3EBDD)]" />
                            )}
                            <span className="min-w-0 flex-1 truncate">{project.title}</span>
                            <ChevronRightIcon
                              className="h-4 w-4 flex-shrink-0"
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}
