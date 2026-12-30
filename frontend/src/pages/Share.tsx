import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import LoadFailed from '../components/LoadFailed'
import PageTitle from '../components/PageTitle'
import { tellChange } from '../shared/mobileData'
import ProjectPicker from '../features/hub/components/ProjectPicker'
import { importPhotos } from '../features/hub/importPhotos'
import {
  forgetSharedPhotos,
  keepSharedPhotos,
  loadSharedPhotos,
  type SharedPhoto,
} from '../features/hub/sharedPhotos'
import { DataGate } from '../features/hub/dataGate'
import { whyHeldBack } from '../features/phone/whyHeldBack'
import type { MobileDataReason } from '../shared/offline'
import { countLabel } from '../features/hub/utils'
import { ImportIcon } from '../features/workspace/components/icons'
import { createProject } from '../shared/api/projects'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { useSeconds } from '../shared/hooks/useSeconds'
import { needsServer } from '../shared/native'
import { t, count as countOf } from '../shared/i18n'
import { formatNumber } from '../shared/format'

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
          className="h-24 w-24 flex-shrink-0 rounded-lg bg-surface-muted object-cover"
        />
      ))}
      {photos.length > SHOWN_PHOTOS ? (
        <span className="flex h-24 w-24 flex-shrink-0 items-center justify-center rounded-lg bg-surface-muted text-sm font-semibold">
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

/** Without a server, after the files are saved. The first look at a large gallery takes a while. */
function AddingPhotos() {
  const [since] = useState(() => Date.now())
  const seconds = useSeconds(since)
  const title = t('Adding the photos to your library…')
  return (
    <div className="space-y-1.5">
      <div role="status" className="space-y-1.5">
        <p className="text-body font-semibold">{title}</p>
        {/* Mostly, it is done at once. */}
        {seconds >= 2 ? (
          <p className="text-footnote">
            {t(
              'They are saved on this phone. The first time, Arciva looks at all photos of the phone, which can take a minute.'
            )}
          </p>
        ) : null}
      </div>
      <div role="progressbar" aria-label={title} className="progress-unknown" />
      <p className="text-footnote tabular-nums text-text-muted">
        {t('{value} s', { value: seconds })}
      </p>
    </div>
  )
}

/** Photos shared from another app: asks where they go and imports them. */
export default function Share() {
  const pageTitle = t('Import')
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { key: visit } = useLocation()
  const [photos, setPhotos] = useState<SharedPhoto[] | null>(null)
  const [readFailed, setReadFailed] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const readId = useRef(0)
  const [unreadable, setUnreadable] = useState(0)
  /** Since the page is open. */
  const [lost, setLost] = useState(0)
  const missing = unreadable + lost
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [halt, setHalt] = useState<MobileDataReason | null>(null)
  const gate = useRef<DataGate | null>(null)
  const [asking, setAsking] = useState(false)

  const read = useCallback(() => {
    const id = ++readId.current
    return loadSharedPhotos().then(
      (shared) => {
        // Files lost for good are reported only once, even if a newer share arrives meanwhile.
        if (shared.lost) setLost((before) => before + shared.lost)
        if (id !== readId.current) return
        setPhotos(shared.photos)
        setUnreadable(shared.missing)
        setReadFailed(false)
      },
      () => {
        if (id === readId.current) setReadFailed(true)
      }
    )
  }, [])

  useEffect(() => {
    void read()
  }, [read, visit])

  /** Without a server, nothing is sent, so nothing can wait for Wi-Fi either. */
  const keep = async (destination: () => Promise<string | undefined>) => {
    if (!photos?.length || progress) return
    setError(null)
    setProgress({ done: 0, total: photos.length })
    try {
      const projectId = await destination()
      const { failed, reason } = await keepSharedPhotos(photos, projectId, (done) =>
        setProgress({ done, total: photos.length })
      )
      await forgetSharedPhotos(photos.filter(({ key }) => !failed.has(key)).map(({ key }) => key))
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      if (!failed.size) {
        navigate(projectId ? `/projects/${projectId}` : '/library', { replace: true })
        return
      }
      setPhotos(photos.filter(({ key }) => failed.has(key)))
      setError(
        [
          t('{value} could not be imported. Please try again.', {
            value: countLabel(failed.size),
          }),
          reason,
        ]
          .filter(Boolean)
          .join(' ')
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('The import failed. Please try again.'))
    }
    setProgress(null)
  }

  const send = async (destination: () => Promise<string | undefined>) => {
    if (!photos?.length || progress) return
    const bytes = photos.reduce((sum, { file }) => sum + file.size, 0)
    const opened = new DataGate(() => bytes)
    if (!(await opened.open())) return
    gate.current = opened
    setError(null)
    setProgress({ done: 0, total: photos.length })
    try {
      const projectId = await destination()
      const failed = new Set(
        await importPhotos(
          photos.map((photo) => photo.file),
          {
            projectId,
            onProgress: (done) => setProgress({ done, total: photos.length }),
            onHalt: setHalt,
            gate: opened,
          }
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
    opened.close()
    setHalt(null)
    setProgress(null)
  }
  const alone = needsServer()
  const run = alone ? keep : send
  const goOn = async () => {
    setAsking(true)
    // The import hears of it by itself.
    if (await gate.current?.open()) tellChange()
    setAsking(false)
  }

  const discard = async () => {
    setDiscarding(true)
    setError(null)
    try {
      await forgetSharedPhotos((photos ?? []).map((photo) => photo.key))
      navigate('/', { replace: true })
    } catch {
      setError(t('Could not cancel the import. Please try again.'))
      setDiscarding(false)
    }
  }

  const photoCount = photos?.length ? countLabel(photos.length) : ''
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={pageTitle} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page page--reading flex min-h-full flex-col gap-4">
          <PageTitle>{pageTitle}</PageTitle>
          {readFailed ? (
            <LoadFailed onRetry={read}>{t('Could not load the shared photos.')}</LoadFailed>
          ) : photos === null ? (
            <Loading>{t('Loading the photos…')}</Loading>
          ) : !photos.length ? (
            <div className="m-auto">
              <EmptyState
                icon={<ImportIcon />}
                title={t('No shared photos')}
                action={{ label: t('To the library'), onSelect: () => navigate('/library') }}
              >
                {missing
                  ? missingLabel(missing)
                  : t(
                      'Select photos in the gallery of your phone and share them with Arciva. They appear here.'
                    )}
              </EmptyState>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  className="text-title2"
                  aria-label={t('Import {value}', { value: photoCount })}
                  aria-live="polite"
                >
                  {photoCount}
                </h2>
                {progress ? null : (
                  <button
                    type="button"
                    disabled={discarding}
                    aria-busy={discarding}
                    onClick={() => void discard()}
                    className="btn btn--plain"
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
                <p role="alert" className="message message--danger">
                  {error}
                </p>
              ) : null}
              {progress && alone && progress.done === progress.total ? (
                <AddingPhotos />
              ) : progress ? (
                <div role="status" className="space-y-1.5">
                  <p className="text-body font-semibold">
                    {halt ? t('The import waits for Wi-Fi') : t('Importing the photos…')}
                  </p>
                  <progress
                    aria-label={t('Imported photos')}
                    max={progress.total}
                    value={progress.done}
                  />
                  <p className="text-footnote tabular-nums text-text-muted">
                    {t('{value} of {length}', {
                      value: formatNumber(progress.done),
                      length: formatNumber(progress.total),
                    })}
                  </p>
                  {halt ? (
                    <>
                      <p className="text-footnote">
                        {t('{value} The photos wait for Wi-Fi and then go on by themselves.', {
                          value: whyHeldBack(halt, 'files'),
                        })}
                      </p>
                      <button
                        type="button"
                        disabled={asking}
                        onClick={() => void goOn()}
                        className="btn btn--secondary btn--compact"
                      >
                        {t('Go on')}
                      </button>
                    </>
                  ) : null}
                </div>
              ) : (
                <>
                  {alone ? (
                    <p className="field-hint">
                      {t(
                        'The photos are saved in the gallery of this phone, in the album “Shared”. Those that are there already are not saved again.'
                      )}
                    </p>
                  ) : null}
                  <fieldset disabled={discarding} className="min-w-0">
                    <ProjectPicker
                      onPick={(project) => void run(async () => project.id)}
                      onCreate={(title) =>
                        void run(async () => (await createProject({ title })).id)
                      }
                      onNone={() => void run(async () => undefined)}
                      noneLabel={alone ? t('No project of their own') : t('Only to the library')}
                    />
                  </fieldset>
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
