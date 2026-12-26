import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import ModalShell from '../components/modals/ModalShell'
import NoticeBar from '../components/NoticeBar'
import { OverflowMenu, type OverflowMenuItem } from '../components/OverflowMenu'
import PageTitle from '../components/PageTitle'
import { useAnalogTools } from '../features/auth/useAnalogTools'
import { kelvinText, PROFILES_KEY, TABLES_KEY } from '../features/color/colorValues'
import { NewFilmDialog } from '../features/color/NewFilmDialog'
import { TABLE_FILES, useTableImport } from '../features/color/useTableImport'
import {
  changeColorProfile,
  deleteColorProfile,
  fetchColorProfiles,
  profileFile,
  type ColorProfile,
} from '../shared/api/colorProfiles'
import {
  deleteLookupTable,
  fetchLookupTables,
  lookupTableFile,
  renameLookupTable,
  type LookupTable,
} from '../shared/api/lookupTables'
import { triggerBrowserDownload } from '../shared/downloads'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import TrashIcon from '../shared/icons/TrashIcon'
import { t } from '../shared/i18n'

type Entry = { id: string; name: string; kind: 'profile' | 'table' }
type Task = { do: 'rename' | 'delete'; entry: Entry }

const SOURCES: Record<LookupTable['source'], string> = {
  file: t('Imported'),
  edits: t('Made from edits'),
  film: t('Made from a film profile'),
}

function describe({ camera, calibration, film }: ColorProfile): string {
  if (calibration)
    return [
      camera ?? t('Unknown camera'),
      ...calibration.lights.map(({ label, kelvin }) =>
        label ? `${label} (${kelvinText(kelvin)})` : kelvinText(kelvin)
      ),
    ].join(' · ')
  if (!film) return ''
  const state = film.look
    ? film.source === 'raw'
      ? t('for RAW photos')
      : t('for lookup tables')
    : t('not finished')
  return [film.film, film.light, state].filter(Boolean).join(' · ')
}

function Section({
  title,
  intro,
  empty,
  action,
  children,
}: {
  title: string
  intro: string
  /** What to do first, as long as there is nothing. */
  empty: React.ReactNode | false
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section aria-label={title} className="rounded-card border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-headline">{title}</h2>
          <p className="text-footnote text-text-muted">{intro}</p>
        </div>
        {action}
      </div>
      {empty ? (
        <p className="border-t border-border p-4 text-body text-text-muted">{empty}</p>
      ) : (
        <ul className="border-t border-border">{children}</ul>
      )}
    </section>
  )
}

function Row({
  name,
  details,
  to,
  items,
}: {
  name: string
  details: string
  /** The page behind the name. */
  to?: string
  items: OverflowMenuItem[]
}) {
  const text = (
    <>
      <span className="block truncate text-body font-semibold">{name}</span>
      <span className="block text-caption text-text-muted">{details}</span>
    </>
  )
  return (
    <li className="flex min-h-control items-center gap-2 border-b border-border pr-2 last:border-b-0">
      {to ? (
        <Link to={to} className="min-w-0 flex-1 px-4 py-2 hover:bg-surface-hover">
          {text}
        </Link>
      ) : (
        <div className="min-w-0 flex-1 px-4 py-2">{text}</div>
      )}
      <OverflowMenu items={items} label={t('Actions for {name}', { name })} />
    </li>
  )
}

/** Calibrations of cameras, profiles of films, and lookup tables. */
export default function ColorProfiles() {
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const profiles = useQuery({ queryKey: PROFILES_KEY, queryFn: fetchColorProfiles })
  const tables = useQuery({ queryKey: TABLES_KEY, queryFn: fetchLookupTables })
  const [task, setTask] = useState<Task | null>(null)
  const [creating, setCreating] = useState(false)
  const { analogTools } = useAnalogTools()
  // Coming from the profile that the table was made of.
  const [notice, setNotice] = useState<{ message: string } | null>(() => {
    const added = (location.state as { added?: string } | null)?.added
    return added ? { message: t('Lookup table “{added}” made.', { added }) } : null
  })
  const closeNotice = useCallback(() => setNotice(null), [])
  const fileRef = useRef<HTMLInputElement | null>(null)
  const files = useTableImport((added) =>
    setNotice({
      message:
        added.length === 1
          ? t('“{name}” imported.', { name: added[0].name })
          : t('{length} lookup tables imported.', { length: added.length }),
    })
  )

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: PROFILES_KEY }),
      queryClient.invalidateQueries({ queryKey: TABLES_KEY }),
    ])

  const itemsOf = (entry: Entry, downloads: [string, string][]): OverflowMenuItem[] => [
    { key: 'rename', label: t('Rename…'), onSelect: () => setTask({ do: 'rename', entry }) },
    ...downloads.map(([label, url]) => ({
      key: label,
      label,
      onSelect: () => triggerBrowserDownload(url),
    })),
    {
      key: 'delete',
      label: t('Delete…'),
      separated: true,
      icon: <TrashIcon className="h-5 w-5" />,
      onSelect: () => setTask({ do: 'delete', entry }),
    },
  ]
  const profileRow = (profile: ColorProfile) => {
    const { id, name, calibration, film } = profile
    const downloads: [string, string][] = []
    if (calibration?.from_xyz)
      downloads.push([t('Download for RAW programs (.dcp)'), profileFile(id, 'dcp')])
    if (film?.look) downloads.push([t('Download for photos (.cube)'), profileFile(id, 'cube')])
    if (film?.look && film.source === 'raw')
      downloads.push([t('Download for ACEScct video (.cube)'), profileFile(id, 'footage')])
    return (
      <Row
        key={id}
        name={name}
        details={describe(profile)}
        to={film ? `/color-profiles/film/${id}` : undefined}
        items={itemsOf({ id, name, kind: 'profile' }, downloads)}
      />
    )
  }

  const calibrations = profiles.data?.filter(({ kind }) => kind === 'calibration')
  const films = profiles.data?.filter(({ kind }) => kind === 'film')
  const error = profiles.error ?? tables.error
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Color profiles')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page page--reading flex flex-col gap-4">
          <PageTitle>{t('Color profiles')}</PageTitle>
          {error ? (
            <div role="alert" className="message message--danger">
              <p>{t('Could not load the color profiles. {message}', { message: error.message })}</p>
              <button type="button" onClick={() => void refresh()} className="btn btn--plain">
                {t('Try again')}
              </button>
            </div>
          ) : !calibrations || !films || !tables.data ? (
            <p role="status" className="p-6 text-center text-body">
              {t('Loading the color profiles…')}
            </p>
          ) : (
            <>
              <Section
                title={t('Cameras')}
                intro={t('Calibrations with a color chart, for true colors in RAW photos.')}
                empty={
                  !calibrations.length &&
                  t(
                    'Take a RAW photo of a ColorChecker Classic, open it in a project, and choose Edit, Profile, “Use a color chart”.'
                  )
                }
              >
                {calibrations.map(profileRow)}
              </Section>
              {analogTools || films.length ? (
                <Section
                  title={t('Films')}
                  intro={t('Profiles that give photos the colors of a film that you use.')}
                  empty={
                    !films.length &&
                    t(
                      'Take the same color chart with your camera and on film. Arciva calculates what the film does to the colors.'
                    )
                  }
                  action={
                    <button
                      type="button"
                      onClick={() => setCreating(true)}
                      className="btn btn--primary"
                    >
                      {t('New film profile')}
                    </button>
                  }
                >
                  {films.map(profileRow)}
                </Section>
              ) : null}
              <Section
                title={t('Lookup tables')}
                intro={t(
                  'LUTs for all photos, applied after the other colors in Edit, Lookup Table.'
                )}
                empty={
                  !tables.data.length &&
                  t(
                    'Import .cube, .3dl or HaldCLUT files, or make one of a film profile or of the edits of a photo.'
                  )
                }
                action={
                  <button
                    type="button"
                    disabled={files.busy}
                    onClick={() => fileRef.current?.click()}
                    className="btn btn--secondary"
                  >
                    {files.busy ? t('Importing…') : t('Import files…')}
                  </button>
                }
              >
                {tables.data.map(({ id, name, source }) => (
                  <Row
                    key={id}
                    name={name}
                    details={SOURCES[source]}
                    items={itemsOf({ id, name, kind: 'table' }, [
                      [t('Download (.cube)'), lookupTableFile(id)],
                    ])}
                  />
                ))}
              </Section>
              {files.error ? (
                <p role="alert" className="message message--danger">
                  {files.error}
                </p>
              ) : null}
            </>
          )}
        </div>
      </main>
      <input
        ref={fileRef}
        type="file"
        hidden
        multiple
        accept={TABLE_FILES}
        aria-label={t('Files of lookup tables')}
        onChange={(event) => {
          files.add([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
      {compact ? <BottomNav /> : null}
      {creating ? (
        <NewFilmDialog
          onCreated={(id) => navigate(`/color-profiles/film/${id}`)}
          onClose={() => setCreating(false)}
        />
      ) : null}
      {task ? (
        <TaskDialog
          key={`${task.do} ${task.entry.id}`}
          task={task}
          onDone={(message) => {
            setTask(null)
            setNotice({ message })
            void refresh()
          }}
          onClose={() => setTask(null)}
        />
      ) : null}
      {notice ? <NoticeBar notice={notice} onClose={closeNotice} /> : null}
    </div>
  )
}

function TaskDialog({
  task,
  onDone,
  onClose,
}: {
  task: Task
  onDone: (message: string) => void
  onClose: () => void
}) {
  const { id, name: oldName, kind } = task.entry
  const [name, setName] = useState(oldName)
  const deleting = task.do === 'delete'
  const run = useMutation({
    mutationFn: async () => {
      if (kind === 'table') {
        await (deleting ? deleteLookupTable(id) : renameLookupTable(id, name.trim()))
      } else {
        await (deleting ? deleteColorProfile(id) : changeColorProfile(id, { name: name.trim() }))
      }
    },
    onSuccess: () =>
      onDone(
        deleting
          ? t('“{name}” deleted.', { name: oldName })
          : t('Renamed to “{name}”.', { name: name.trim() })
      ),
  })
  const verb = deleting ? t('Delete') : t('Rename')
  const label = !run.isPending ? verb : deleting ? t('Deleting…') : t('Renaming…')
  const formId = 'color-profile-task'
  return createPortal(
    <ModalShell
      title={
        deleting
          ? kind === 'table'
            ? t('Delete lookup table')
            : t('Delete color profile')
          : kind === 'table'
            ? t('Rename lookup table')
            : t('Rename color profile')
      }
      subtitle={oldName}
      onClose={onClose}
      closeDisabled={run.isPending}
      formId={formId}
      primaryLabel={label}
      primaryDisabled={run.isPending || !name.trim()}
      danger={deleting}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim() && !run.isPending) run.mutate()
        }}
      >
        {deleting ? (
          <p className="text-body">
            {t(
              'This cannot be undone. Photos that use it stay as they are, because their edits keep its values.'
            )}
          </p>
        ) : (
          <label className="field-label">
            {t('Name')}
            <input
              className="field"
              value={name}
              maxLength={80}
              autoFocus
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
        )}
      </form>
      {run.isError ? (
        <p role="alert" className="field-error">
          {run.error.message}
        </p>
      ) : null}
    </ModalShell>,
    document.body
  )
}
