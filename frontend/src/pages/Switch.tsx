import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import PageTitle from '../components/PageTitle'
import { startMove } from '../features/hub/importPhotos'
import { countLabel } from '../features/hub/utils'
import { OTHER_APPS, type OtherApp } from '../features/moving/apps'
import CatalogCard from '../features/moving/CatalogCard'
import { rememberWelcome } from '../features/moving/welcome'
import { useAuth } from '../features/auth/AuthContext'
import {
  albumOf,
  nothingChosen,
  planMove,
  sortFiles,
  type ChosenFiles,
} from '../features/moving/chosenFiles'
import {
  getCatalog,
  listCatalogs,
  matchPhotos,
  sendCatalog,
  type Catalog,
} from '../shared/api/moves'
import { droppedFiles, pathOf, readWindowFolder } from '../shared/droppedFiles'
import { chooseWindowFolder, isInWindow } from '../shared/windowFolder'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { isTouchDevice } from '../shared/photoFiles'
import { LOCALE } from '../shared/language'
import { rich, count, t } from '../shared/i18n'

/** More would bury the projects of the user. */
const MANY_FOLDERS = 50
const READING_POLL_MS = 1000

const button = 'h-11 rounded-full border px-5 text-sm font-semibold disabled:opacity-60'
const mainButton = `${button} border-transparent bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)]`
const otherButton = `${button} border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] hover:border-[var(--text-muted,#6B645B)]`
const card =
  'rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] p-4 text-sm'
const muted = 'text-[var(--text-muted,#6B645B)]'

function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: React.ReactNode
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 flex-shrink-0 accent-[var(--primary,#A56A4A)]"
      />
      <span>{children}</span>
    </label>
  )
}

/** Brings photos over from another app, with its ratings, albums and edits. */
export default function Switch() {
  const { compact } = useCompactLayout()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { user } = useAuth()
  const welcome = Boolean((useLocation().state as { welcome?: boolean } | null)?.welcome)
  const folderInput = useRef<HTMLInputElement>(null)
  const catalogInput = useRef<HTMLInputElement>(null)
  const planRef = useRef<HTMLElement>(null)
  const [otherApp, setOtherApp] = useState<OtherApp | null>(null)
  const [chosen, setChosen] = useState<ChosenFiles>(nothingChosen)
  const [catalogId, setCatalogId] = useState<string | null>(null)
  const [sent, setSent] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [looking, setLooking] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [foldersChosen, setFoldersChosen] = useState<boolean | null>(null)
  const [others, setOthers] = useState(true)
  const [started, setStarted] = useState(0)
  // What is still being sent when another app is chosen no longer counts.
  const attempt = useRef(0)

  const { data: earlier } = useQuery({ queryKey: ['catalogs'], queryFn: listCatalogs })
  const { data: catalog } = useQuery({
    queryKey: ['catalogs', catalogId],
    enabled: Boolean(catalogId),
    queryFn: () => getCatalog(catalogId!),
    refetchInterval: ({ state }) => (state.data?.state === 'reading' ? READING_POLL_MS : false),
  })
  const ready = catalog?.state === 'ready' ? catalog : undefined
  const app = ready?.app ?? otherApp?.app ?? 'other'

  const {
    data: matches,
    error: matchError,
    refetch: matchAgain,
  } = useQuery({
    // The files themselves cannot be compared, but each choice is a new object.
    queryKey: ['catalogs', ready?.id, 'match', chosen.photos.length, started, chosen.photos],
    queryKeyHashFn: () => `match ${ready?.id} ${started} ${chosen.photos.map(pathOf).join('\n')}`,
    enabled: Boolean(ready && chosen.photos.length),
    queryFn: () => matchPhotos(ready!.id, chosen.photos.map(pathOf)),
    gcTime: 0,
  })

  const projectFolders = useMemo(
    () => new Set(chosen.photos.map((file) => albumOf(file, app)).filter(Boolean)).size,
    [app, chosen]
  )
  const folders = foldersChosen ?? projectFolders <= MANY_FOLDERS
  const waitsForCatalog =
    sent !== null || Boolean(catalogId && !ready && catalog?.state !== 'failed')
  const plan = useMemo(
    () =>
      !chosen.photos.length || waitsForCatalog || (ready && !matches)
        ? null
        : planMove(chosen, app, { matches: ready && matches, folders, others }),
    [app, chosen, folders, matches, others, ready, waitsForCatalog]
  )

  useEffect(() => {
    if (ready) void queryClient.invalidateQueries({ queryKey: ['catalogs'], exact: true })
  }, [queryClient, ready])

  useEffect(() => {
    if (welcome && user) rememberWelcome(user.id)
  }, [user, welcome])

  const planShown = Boolean(plan)
  useEffect(() => {
    // It is below the catalog, where nobody would look for it.
    if (planShown) planRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' })
  }, [planShown])

  const chooseApp = (next: OtherApp | null) => {
    attempt.current += 1
    setOtherApp(next)
    setChosen(nothingChosen())
    setCatalogId(null)
    setSent(null)
    setError(null)
    setFoldersChosen(null)
    setStarted(0)
  }

  const readCatalog = async (file: File) => {
    const mine = attempt.current
    setError(null)
    setCatalogId(null)
    setSent(0)
    try {
      const { id } = await sendCatalog(file, (part) => mine === attempt.current && setSent(part))
      if (mine === attempt.current) setCatalogId(id)
    } catch (reason) {
      if (mine === attempt.current)
        setError(reason instanceof Error ? reason.message : t('The catalog could not be sent.'))
    }
    if (mine === attempt.current) setSent(null)
  }

  const takeFiles = (files: File[]) => {
    const found = sortFiles(files)
    setStarted(0)
    setError(null)
    if (found.photos.length) setChosen(found)
    if (found.catalogs.length > 1)
      setError(
        t('There are {length} catalogs. Choose the one you use: {value}', {
          length: found.catalogs.length,
          value: found.catalogs.map(pathOf).join(', '),
        })
      )
    else if (found.catalogs.length) void readCatalog(found.catalogs[0])
    else if (!found.photos.length) setError(t('There are no photos and no catalogs in it.'))
  }

  const chooseFolder = async () => {
    if (!isInWindow()) {
      folderInput.current?.click()
      return
    }
    const mine = attempt.current
    setError(null)
    setLooking(true)
    try {
      const folder = await chooseWindowFolder()
      const files = folder && (await readWindowFolder(folder))
      if (files && mine === attempt.current) takeFiles(files)
    } catch (reason) {
      if (mine === attempt.current) setError((reason as Error).message)
    }
    setLooking(false)
  }

  const start = () => {
    if (!plan?.photos.length) return
    startMove(plan.photos, queryClient)
    setStarted(plan.photos.length)
    setChosen(nothingChosen())
  }

  const known = (earlier ?? []).filter(
    (entry): entry is Catalog =>
      entry.state === 'ready' && entry.id !== catalogId && entry.app === otherApp?.app
  )

  const title = welcome ? t('Welcome to Arciva') : t('Switch to Arciva')
  return (
    <div className="app-screen flex flex-col bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <AppHeader title={title} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page page--reading flex flex-col gap-4">
          <PageTitle
            hint={
              welcome
                ? t('How do you want to begin? You can do both, one after the other.')
                : t(
                    'Arciva takes over your photos with their ratings, keywords, albums and edits. Your other app and its files stay as they are.'
                  )
            }
          >
            {title}
          </PageTitle>

          {!otherApp ? (
            <>
              {welcome ? (
                <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
                  <div>
                    <h2 className="text-headline">{t('Start with new photos')}</h2>
                    <p className={muted}>{t('From your camera, your phone or a folder.')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/', { replace: true })}
                    className="btn btn--primary"
                  >
                    {t('Start')}
                  </button>
                </div>
              ) : null}
              <h2 className="text-headline">
                {welcome ? t('Or bring photos from another app') : t('Which app do you come from?')}
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {OTHER_APPS.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => chooseApp(entry)}
                      className="min-h-14 w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-4 text-left text-sm font-semibold hover:border-[var(--text-muted,#6B645B)]"
                    >
                      {entry.name}
                    </button>
                  </li>
                ))}
              </ul>
              {welcome ? (
                <p className={`text-sm ${muted}`}>
                  {t('You can also do this later: Settings, Switch from another app.')}
                </p>
              ) : null}
              {isTouchDevice() ? (
                <p className={`text-sm ${muted}`}>
                  {t(
                    'This is easier on the computer that has your photos. Open Arciva there and choose Settings, Switch from another app.'
                  )}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <section className={card}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold">{otherApp.name}</h2>
                  <button
                    type="button"
                    onClick={() => chooseApp(null)}
                    className="-my-2 h-11 px-2 text-[13px] font-semibold underline"
                  >
                    {t('Other app')}
                  </button>
                </div>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5">
                  {otherApp.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <p className={`mt-3 ${muted}`}>
                  <span className="font-semibold">{t('Comes along:')}</span> {otherApp.brings}
                </p>
              </section>

              <section
                aria-label={t('Files to bring along')}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setDragActive(false)
                  setLooking(true)
                  void droppedFiles(event.dataTransfer)
                    .then(takeFiles)
                    .finally(() => setLooking(false))
                }}
                className={`flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-5 text-center text-sm ${
                  dragActive
                    ? 'border-[var(--primary,#A56A4A)] bg-[var(--sand-100,#F3EBDD)]'
                    : 'border-[var(--border,#E1D3B9)]'
                }`}
              >
                <div className="flex flex-wrap justify-center gap-2">
                  {otherApp.catalog ? (
                    <button
                      type="button"
                      disabled={sent !== null}
                      onClick={() => catalogInput.current?.click()}
                      className={ready ? otherButton : mainButton}
                    >
                      {catalogId ? t('Choose another catalog') : t('Choose catalog')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={looking}
                    onClick={() => void chooseFolder()}
                    className={otherApp.catalog && !ready ? otherButton : mainButton}
                  >
                    {t('Choose folder with photos')}
                  </button>
                </div>
                <p className={muted}>
                  {looking
                    ? t('Looking through the folders…')
                    : t('You can also drag files and folders here.')}
                </p>
                <input
                  ref={catalogInput}
                  type="file"
                  aria-label={t('Catalog')}
                  // Phones do not know these files and would offer none at all.
                  accept={isTouchDevice() ? undefined : otherApp.catalog}
                  className="hidden"
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? [])
                    event.target.value = ''
                    if (files.length) void readCatalog(files[0])
                  }}
                />
                <input
                  ref={folderInput}
                  type="file"
                  multiple
                  aria-label={t('Folder with photos')}
                  className="hidden"
                  {...{ webkitdirectory: '' }}
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? [])
                    event.target.value = ''
                    if (files.length) takeFiles(files)
                  }}
                />
              </section>

              {!catalogId && sent === null && known.length ? (
                <section className={card}>
                  <h2 className="font-semibold">{t('Go on with a catalog')}</h2>
                  <p className={muted}>
                    {t('Arciva has read it before, and leaves out the photos that have arrived.')}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {known.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => setCatalogId(entry.id)}
                        className={otherButton}
                      >
                        {entry.name}, {new Date(entry.created_at).toLocaleDateString(LOCALE)}
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              {error ? (
                <p role="alert" className="text-sm text-[var(--danger,#C73A37)]">
                  {error}
                </p>
              ) : null}
              <CatalogCard
                sent={sent}
                catalog={catalog}
                wantsPhotos={!chosen.photos.length && !started}
              />

              {matchError ? (
                <div role="alert" className={card}>
                  <p>
                    {t('The photos could not be compared with the catalog: {message}', {
                      message: matchError.message,
                    })}
                  </p>
                  <button
                    type="button"
                    onClick={() => void matchAgain()}
                    className={`${otherButton} mt-2`}
                  >
                    {t('Try again')}
                  </button>
                </div>
              ) : null}
              {chosen.photos.length && ready && !matches && !matchError ? (
                <p role="status" className={`text-sm ${muted}`}>
                  {t('Looking for {value} in the catalog…', {
                    value: countLabel(chosen.photos.length),
                  })}
                </p>
              ) : null}

              {plan ? (
                <section ref={planRef} className={card} aria-label={t('Photos to bring along')}>
                  <h2 className="text-base font-semibold">
                    {t('{value} found', { value: countLabel(chosen.photos.length) })}
                  </h2>
                  {ready ? (
                    <ul className={`mt-1 space-y-0.5 ${muted}`}>
                      <li>
                        {t('{known} in the catalog', { known: plan.known.toLocaleString(LOCALE) })}
                      </li>
                      {plan.arrived ? (
                        <li>
                          {t('{arrived} of them are in Arciva already', {
                            arrived: plan.arrived.toLocaleString(LOCALE),
                          })}
                        </li>
                      ) : null}
                      {ready.summary && ready.summary.photos > plan.known ? (
                        <li>
                          {t('{value} other photos of the catalog are not in this folder', {
                            value: (ready.summary.photos - plan.known).toLocaleString(LOCALE),
                          })}
                        </li>
                      ) : null}
                      {plan.unknown ? (
                        <li>
                          {t('{unknown} not in the catalog', {
                            unknown: plan.unknown.toLocaleString(LOCALE),
                          })}
                        </li>
                      ) : null}
                      {plan.unclear ? (
                        <li>
                          {t(
                            '{unclear} whose name the catalog has several times. Choose the folder above them, so that the folders tell them apart.',
                            { unclear: plan.unclear.toLocaleString(LOCALE) }
                          )}
                        </li>
                      ) : null}
                    </ul>
                  ) : otherApp.catalog ? (
                    <p className={`mt-1 ${muted}`}>
                      {t(
                        'Without the catalog, only what is in the photos and in XMP files comes along.'
                      )}
                    </p>
                  ) : null}
                  {ready && plan.unknown + plan.unclear > 0 ? (
                    <Check checked={others} onChange={setOthers}>
                      {t('Also bring photos without an entry in the catalog')}
                    </Check>
                  ) : null}
                  {!ready && projectFolders ? (
                    <Check checked={folders} onChange={setFoldersChosen}>
                      {app === 'google-photos'
                        ? t('Make a project of each album ({projectFolders})', {
                            projectFolders: projectFolders.toLocaleString(LOCALE),
                          })
                        : t('Make a project of each folder ({projectFolders})', {
                            projectFolders: projectFolders.toLocaleString(LOCALE),
                          })}
                    </Check>
                  ) : null}
                  <button
                    type="button"
                    disabled={!plan.photos.length}
                    onClick={start}
                    className={`${mainButton} mt-3 w-full sm:w-auto`}
                  >
                    {plan.photos.length
                      ? t('Bring {value} to Arciva', { value: countLabel(plan.photos.length) })
                      : t('All photos are here')}
                  </button>
                </section>
              ) : null}

              {started ? (
                <section role="status" className={card}>
                  <h2 className="text-base font-semibold">
                    {count(started, '{started} is on the way', '{started} are on the way', {
                      started: countLabel(started),
                    })}
                  </h2>
                  <p className="mt-1">
                    {t(
                      'You can use Arciva in the meantime. Keep this tab open until everything has arrived. If it stops, come back here and choose the same again: photos that are here already are not doubled.'
                    )}
                  </p>
                  <p className={`mt-2 ${muted}`}>
                    {rich(
                      'Arciva develops photos in its own way, so edits come close but do not look exactly the same. <0>Open the library</0>',
                      [<Link to="/library" className="underline" />]
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/')}
                    className={`${mainButton} mt-3`}
                  >
                    {t('Go to the projects')}
                  </button>
                </section>
              ) : null}
            </>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}
