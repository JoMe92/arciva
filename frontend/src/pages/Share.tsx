import React, { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import ProjectPicker from '../features/hub/components/ProjectPicker'
import { importPhotos } from '../features/hub/importPhotos'
import {
  forgetSharedPhotos,
  loadSharedPhotos,
  type SharedPhoto,
} from '../features/hub/sharedPhotos'
import { askBefore } from '../shared/mobileData'
import { countLabel } from '../features/hub/utils'
import { createProject } from '../shared/api/projects'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { t, count as countOf } from '../shared/i18n'

const SHOWN_PHOTOS = 12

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

const missingLabel = (count: number) =>
  countOf(
    count,
    '{n} photo could not be read. Please share it again.',
    '{n} photos could not be read. Please share them again.'
  )

/** Photos shared from another app: asks where they go and imports them. */
export default function Share() {
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { key: visit } = useLocation()
  const [photos, setPhotos] = useState<SharedPhoto[] | null>(null)
  const [missing, setMissing] = useState(0)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadSharedPhotos()
      .then((shared) => {
        setPhotos(shared.photos)
        setMissing(shared.missing)
      })
      .catch(() => setPhotos([]))
    // More may be shared while this page is open.
  }, [visit])

  const run = async (destination: () => Promise<string | undefined>) => {
    if (!photos?.length || progress) return
    if (!(await askBefore(photos.reduce((sum, { file }) => sum + file.size, 0)))) return
    setError(null)
    setProgress({ done: 0, total: photos.length })
    try {
      const projectId = await destination()
      const failed = new Set(
        await importPhotos(
          photos.map((photo) => photo.file),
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
      setError(
        t('{value} could not be imported. Please try again.', { value: countLabel(failed.size) })
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('The import failed. Please try again.'))
    }
    setProgress(null)
  }

  const discard = async () => {
    await forgetSharedPhotos((photos ?? []).map((photo) => photo.key))
    navigate('/', { replace: true })
  }

  return (
    <div className="app-screen flex flex-col bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <AppHeader title={t('Import')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
          {photos === null ? (
            <p role="status" className="py-10 text-center text-sm text-text-muted">
              {t('Getting the photos…')}
            </p>
          ) : !photos.length ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted,#6B645B)]">
              {missing
                ? missingLabel(missing)
                : t(
                    'There are no shared photos. Choose photos in the gallery of your phone and share them with Arciva.'
                  )}
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-lg font-semibold">
                  {t('Import {value}', { value: countLabel(photos.length) })}
                </h1>
                {progress ? null : (
                  <button
                    type="button"
                    onClick={() => void discard()}
                    className="h-11 px-2 text-[13px] font-semibold"
                  >
                    {t('Cancel')}
                  </button>
                )}
              </div>
              <PhotoStrip photos={photos} />
              {missing ? (
                <p role="status" className="message message--warning">
                  {missingLabel(missing)}
                </p>
              ) : null}
              {error ? (
                <p role="alert" className="text-sm text-[var(--danger,#C73A37)]">
                  {error}
                </p>
              ) : null}
              {progress ? (
                <div role="status" className="flex flex-col gap-2 text-sm font-semibold">
                  {t('Importing {done} of {total}…', {
                    done: progress.done,
                    total: progress.total,
                  })}
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--sand-100,#F3EBDD)]">
                    <div
                      className="h-full bg-[var(--primary,#A56A4A)] transition-all"
                      style={{ width: `${(progress.done / progress.total) * 100}%` }}
                    />
                  </div>
                </div>
              ) : (
                <ProjectPicker
                  onPick={(project) => void run(async () => project.id)}
                  onCreate={(title) => void run(async () => (await createProject({ title })).id)}
                  onNone={() => void run(async () => undefined)}
                  noneLabel={t('Only to the library')}
                />
              )}
            </>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}
