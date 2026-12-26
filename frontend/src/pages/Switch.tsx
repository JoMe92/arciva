import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import PageTitle from '../components/PageTitle'
import Loading from '../components/Loading'
import Section from '../components/Section'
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
import { chooseWindowFolder } from '../shared/windowFolder'
import { isInWindow } from '../shared/windowKey'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { isTouchDevice } from '../shared/photoFiles'
import { formatDate, formatNumber } from '../shared/format'
import { rich, count, t } from '../shared/i18n'

/** More would bury the projects of the user. */
const MANY_FOLDERS = 50
const READING_POLL_MS = 1000

// Each step of the page has one action that leads on.
const mainButton = 'btn btn--primary'
const otherButton = 'btn btn--secondary'
const muted = 'text-text-muted'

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
        className="accent-primary"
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
  const planRef = useRef<HTMLDivElement>(null)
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
  // Only one step leads on at a time: choosing the files, bringing them, leaving the page.
  const choosing = !planShown && !started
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
        <div className="page page--reading flex flex-col gap-8 text-body">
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
                <Section
                  page
                  title={t('Start with new photos')}
                  hint={t('From your camera, your phone or a folder.')}
                >
                  <button
                    type="button"
                    onClick={() => navigate('/', { replace: true })}
                    className="btn btn--primary"
                  >
                    {t('Start')}
                  </button>
                </Section>
              ) : null}
              <Section
                page
                title={
                  welcome ? t('Or bring photos from another app') : t('Which app do you come from?')
                }
              >
                <ul className="grid gap-2 sm:grid-cols-2">
                  {OTHER_APPS.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => chooseApp(entry)}
                        className="btn btn--secondary min-h-14 w-full justify-start rounded-card text-left"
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
              </Section>
            </>
          ) : (
            <>
              <Section
                page
                title={otherApp.name}
                side={
                  <button
                    type="button"
                    onClick={() => chooseApp(null)}
                    className="btn btn--secondary btn--compact"
                  >
                    {t('Other app')}
                  </button>
                }
              >
                <ol className="list-decimal space-y-1.5 pl-7">
                  {otherApp.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <p className={muted}>
                  <span className="font-semibold">{t('Comes along:')}</span> {otherApp.brings}
                </p>
              </Section>

              <div
                role="group"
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
                className={`flex flex-col items-center gap-3 rounded-card border-2 border-dashed p-5 text-center text-sm ${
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
                      className={choosing && !ready ? mainButton : otherButton}
                    >
                      {catalogId ? t('Choose another catalog') : t('Choose catalog')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={looking}
                    onClick={() => void chooseFolder()}
                    className={choosing && !(otherApp.catalog && !ready) ? mainButton : otherButton}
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
              </div>

              {!catalogId && sent === null && known.length ? (
                <Section
                  page
                  title={t('Go on with a catalog')}
                  hint={t(
                    'Arciva has read it before, and leaves out the photos that have arrived.'
                  )}
                >
                  <div className="flex flex-wrap gap-2">
                    {known.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => setCatalogId(entry.id)}
                        className={otherButton}
                      >
                        {entry.name}, {formatDate(entry.created_at)}
                      </button>
                    ))}
                  </div>
                </Section>
              ) : null}

              {error ? (
                <p role="alert" className="message message--danger">
                  {error}
                </p>
              ) : null}
              <CatalogCard
                sent={sent}
                catalog={catalog}
                wantsPhotos={!chosen.photos.length && !started}
              />

              {matchError ? (
                <div role="alert" className="message message--danger">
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
                <Loading>
                  {t('Looking for {value} in the catalog…', {
                    value: countLabel(chosen.photos.length),
                  })}
                </Loading>
              ) : null}

              {plan ? (
                <div ref={planRef}>
                  <Section
                    page
                    title={t('{value} found', { value: countLabel(chosen.photos.length) })}
                  >
                    {ready ? (
                      <ul className={`space-y-0.5 ${muted}`}>
                        <li>
                          {t('{known} in the catalog', {
                            known: formatNumber(plan.known),
                          })}
                        </li>
                        {plan.arrived ? (
                          <li>
                            {t('{arrived} of them are in Arciva already', {
                              arrived: formatNumber(plan.arrived),
                            })}
                          </li>
                        ) : null}
                        {ready.summary && ready.summary.photos > plan.known ? (
                          <li>
                            {t('{value} other photos of the catalog are not in this folder', {
                              value: formatNumber(ready.summary.photos - plan.known),
                            })}
                          </li>
                        ) : null}
                        {plan.unknown ? (
                          <li>
                            {t('{unknown} not in the catalog', {
                              unknown: formatNumber(plan.unknown),
                            })}
                          </li>
                        ) : null}
                        {plan.unclear ? (
                          <li>
                            {t(
                              '{unclear} whose name the catalog has several times. Choose the folder above them, so that the folders tell them apart.',
                              { unclear: formatNumber(plan.unclear) }
                            )}
                          </li>
                        ) : null}
                      </ul>
                    ) : otherApp.catalog ? (
                      <p className={muted}>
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
                              projectFolders: formatNumber(projectFolders),
                            })
                          : t('Make a project of each folder ({projectFolders})', {
                              projectFolders: formatNumber(projectFolders),
                            })}
                      </Check>
                    ) : null}
                    <button
                      type="button"
                      disabled={!plan.photos.length}
                      onClick={start}
                      className={`${mainButton} w-full sm:w-auto`}
                    >
                      {plan.photos.length
                        ? t('Bring {value} to Arciva', { value: countLabel(plan.photos.length) })
                        : t('All photos are here')}
                    </button>
                  </Section>
                </div>
              ) : null}

              {started ? (
                <div role="status">
                  <Section
                    page
                    title={count(started, '{started} is on the way', '{started} are on the way', {
                      started: countLabel(started),
                    })}
                  >
                    <p>
                      {t(
                        'You can use Arciva in the meantime. Keep this tab open until everything has arrived. If it stops, come back here and choose the same again: photos that are here already are not doubled.'
                      )}
                    </p>
                    <p className={muted}>
                      {rich(
                        'Arciva develops photos in its own way, so edits come close but do not look exactly the same. <0>Open the library</0>',
                        [<Link to="/library" className="underline" />]
                      )}
                    </p>
                    <Link to="/" className={`${planShown ? otherButton : mainButton}`}>
                      {t('Go to the projects')}
                    </Link>
                  </Section>
                </div>
              ) : null}
            </>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}
