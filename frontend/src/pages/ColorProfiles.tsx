import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import Field from '../components/Field'
import List, { ListRow, type RowAction } from '../components/List'
import ModalShell from '../components/modals/ModalShell'
import NoticeBar from '../components/NoticeBar'
import PageTitle from '../components/PageTitle'
import { ChartDialog } from '../features/color/ChartDialog'
import { useAnalogTools } from '../features/auth/useAnalogTools'
import Loading from '../components/Loading'
import Section from '../components/Section'
import { kelvinText, PROFILES_KEY, TABLES_KEY } from '../features/color/colorValues'
import { NewFilmDialog } from '../features/color/NewFilmDialog'
import { PhotoPicker } from '../features/color/PhotoPicker'
import { TABLE_FILES, useTableImport } from '../features/color/useTableImport'
import { withBase } from '../shared/api/base'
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
import type { ImageHubAsset } from '../shared/api/hub'
import { triggerBrowserDownload } from '../shared/downloads'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import TrashIcon from '../shared/icons/TrashIcon'
import { t } from '../shared/i18n'
import LoadFailed from '../components/LoadFailed'

type Entry = { id: string; name: string; kind: 'profile' | 'table' }
type Task = { do: 'rename' | 'delete'; entry: Entry }

const SOURCES: Record<LookupTable['source'], string> = {
  file: t('Imported'),
  edits: t('Made from edits'),
  film: t('Made from a film profile'),
}

/** Calibrations are listed below their camera, so they only name their lights. */
function describe({ calibration, film }: ColorProfile): string {
  if (calibration)
    return calibration.lights
      .map(({ label, kelvin }) => (label ? `${label} (${kelvinText(kelvin)})` : kelvinText(kelvin)))
      .join(' · ')
  if (!film) return ''
  const state = film.look
    ? film.source === 'raw'
      ? t('for RAW photos')
      : t('for lookup tables')
    : t('not finished')
  return [film.film, film.light, state].filter(Boolean).join(' · ')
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
  /** First the photo of the chart is chosen, then the chart is read in it. */
  const [calibrating, setCalibrating] = useState<'choosing' | ImageHubAsset | null>(null)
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

  const itemsOf = (entry: Entry, downloads: [string, string][]): RowAction[] => [
    { key: 'rename', label: t('Rename…'), onSelect: () => setTask({ do: 'rename', entry }) },
    ...downloads.map(([label, url]) => ({
      key: label,
      label,
      onSelect: () => triggerBrowserDownload(url),
    })),
    {
      key: 'delete',
      label: t('Delete…'),
      danger: true,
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
      <ListRow
        key={id}
        title={name}
        detail={describe(profile)}
        to={film ? `/color-profiles/film/${id}` : undefined}
        actions={itemsOf({ id, name, kind: 'profile' }, downloads)}
      />
    )
  }

  const calibrations = profiles.data?.filter(({ kind }) => kind === 'calibration')
  const cameras = new Map<string, ColorProfile[]>()
  for (const profile of calibrations ?? []) {
    const camera = profile.camera ?? t('Unknown camera')
    cameras.set(camera, [...(cameras.get(camera) ?? []), profile])
  }
  const films = profiles.data?.filter(({ kind }) => kind === 'film')
  const error = profiles.error ?? tables.error
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Color profiles')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page page--reading flex min-h-full flex-col gap-8">
          <PageTitle hint={t('How your cameras and films see colors, and your lookup tables.')}>
            {t('Color profiles')}
          </PageTitle>
          {error ? (
            <LoadFailed onRetry={refresh}>
              {t('Could not load the color profiles. {message}', { message: error.message })}
            </LoadFailed>
          ) : !calibrations || !films || !tables.data ? (
            <Loading>{t('Loading the color profiles…')}</Loading>
          ) : (
            <>
              <Section
                page
                title={t('Cameras')}
                hint={t(
                  'Calibrations with a color chart, for true colors in RAW photos. You apply them in a project under Edit, Develop, Calibration.'
                )}
                side={
                  <button
                    type="button"
                    onClick={() => setCalibrating('choosing')}
                    className="btn btn--secondary"
                  >
                    {t('Calibrate a camera…')}
                  </button>
                }
              >
                {cameras.size ? (
                  [...cameras].map(([camera, own]) => (
                    <Section page key={camera} title={camera}>
                      <List label={camera}>{own.map(profileRow)}</List>
                    </Section>
                  ))
                ) : (
                  <List
                    empty={t(
                      'Take a RAW photo of a ColorChecker Classic in the light you work in, import it, and choose “Calibrate a camera”.'
                    )}
                  />
                )}
              </Section>
              {analogTools || films.length ? (
                <Section
                  page
                  title={t('Films')}
                  hint={t('Profiles that give photos the colors of a film that you use.')}
                  side={
                    <button
                      type="button"
                      onClick={() => setCreating(true)}
                      className="btn btn--secondary"
                    >
                      {t('New film profile')}
                    </button>
                  }
                >
                  <List
                    empty={t(
                      'Take the same color chart with your camera and on film. Arciva calculates what the film does to the colors.'
                    )}
                  >
                    {films.map(profileRow)}
                  </List>
                </Section>
              ) : null}
              <Section
                page
                title={t('Lookup tables')}
                hint={t(
                  'LUTs for all photos, applied after the other colors in Edit, Looks, Lookup Table.'
                )}
                side={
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
                <List
                  empty={t(
                    'Import .cube, .3dl or HaldCLUT files, or make one of a film profile or of the edits of a photo.'
                  )}
                >
                  {tables.data.map(({ id, name, source }) => (
                    <ListRow
                      key={id}
                      title={name}
                      detail={SOURCES[source]}
                      actions={itemsOf({ id, name, kind: 'table' }, [
                        [t('Download (.cube)'), lookupTableFile(id)],
                      ])}
                    />
                  ))}
                </List>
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
      {calibrating === 'choosing' ? (
        <PhotoPicker
          title={t('Calibrate a camera')}
          subtitle={t('Choose the RAW photo that shows the color chart.')}
          raw
          onChoose={setCalibrating}
          onClose={() => setCalibrating(null)}
        />
      ) : calibrating ? (
        createPortal(
          <ChartDialog
            photo={{ id: calibrating.asset_id, name: calibrating.original_filename }}
            src={
              withBase(
                calibrating.preview_url ?? calibrating.medium_url ?? calibrating.thumb_url
              ) ?? ''
            }
            onSaved={(name) => {
              setNotice({ message: t('Calibration “{name}” saved.', { name }) })
              void refresh()
            }}
            onBack={() => setCalibrating('choosing')}
            onClose={() => setCalibrating(null)}
          />,
          document.body
        )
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
          <Field label={t('Name')}>
            {(field) => (
              <input
                {...field}
                value={name}
                maxLength={80}
                autoFocus
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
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
