import { useEffect, useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Field from '../../components/Field'
import ModalShell from '../../components/modals/ModalShell'
import { listProjects } from '../../shared/api/projects'
import {
  fetchBackup,
  type BackupAlbum,
  type BackupRule,
  type BackupStatus,
} from '../../shared/backup'
import { needsServer } from '../../shared/native'
import { newId } from '../../shared/newId'
import { formatDate, formatNumber } from '../../shared/format'
import { t } from '../../shared/i18n'
import { askAboutPhoneAi } from './aiQuestion'
import { problems } from './problems'
import { useBackupChange, useSaveRule, withPermission } from './useBackup'
import { ruleTitle } from './waits'

const LIBRARY = ''
const NEW = 'new'

const startOfToday = () => new Date().setHours(0, 0, 0, 0)

/** Makes or changes a rule of the backup: albums, project and network. */
export default function RuleDialog({
  status,
  rule,
  project: given,
  onClose,
  onSaved,
}: {
  status: BackupStatus
  /** Without one, it is a new rule. */
  rule?: BackupRule
  /** The project that the user comes from. It cannot be chosen then. */
  project?: { id: string; title: string }
  onClose: () => void
  onSaved?: () => void
}) {
  const albums = status.albums ?? []
  const others = (status.rules ?? []).filter(({ id }) => id !== rule?.id)
  const form = useId()
  const alone = needsServer()
  const [changed, setChanged] = useState<Set<string> | null>(null)
  // The albums of a new phone only come with the permission, after the dialog has opened.
  const chosen =
    changed ??
    new Set(
      rule ? rule.albums : albums.filter((album) => album.chosen && !album.rule).map(({ id }) => id)
    )
  const [target, setTarget] = useState(given?.id ?? rule?.project ?? LIBRARY)
  const [title, setTitle] = useState('')
  const [mobileData, setMobileData] = useState(rule?.mobileData ?? false)
  const [onlyNew, setOnlyNew] = useState(rule?.from != null)
  const [missing, setMissing] = useState<string | null>(null)
  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: listProjects,
    enabled: !given,
  })
  const save = useSaveRule(problems()['not-permitted'])
  const permission = useBackupChange()

  const { permitted } = status
  const { mutate: ask } = permission
  useEffect(() => {
    if (!permitted) ask(withPermission(fetchBackup, problems()['not-permitted']))
  }, [permitted, ask])

  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChanged(next)
  }
  const nameOf = (id: string) =>
    given?.title ??
    projects.find((project) => project.id === id)?.title ??
    (id === rule?.project ? rule.title : null)

  const isFirst = !rule && !status.rules?.length
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (save.isPending) return
    if (permitted && !chosen.size) return setMissing(t('Choose at least one album.'))
    if (target === NEW && !title.trim()) return setMissing(t('Give the new project a name.'))
    setMissing(null)
    const project = target === NEW ? newId() : target || null
    const choice = {
      albums: [...chosen],
      project,
      title: target === NEW ? title.trim() : project && nameOf(project),
      // Only a new one may be created. Others may be deleted before the first photo arrives.
      projectExists: target !== NEW,
      mobileData,
      from: onlyNew ? (rule?.from ?? startOfToday()) : null,
    }
    save.mutate(
      { ...choice, ...(rule && { id: rule.id }) },
      {
        onSuccess: () => {
          onSaved?.()
          if (isFirst && !alone) askAboutPhoneAi()
          onClose()
        },
      }
    )
  }
  const takenBy = (album: BackupAlbum) => others.find(({ id }) => id === album.rule)
  // The first own rule turns the backup on, and only one account can have it.
  const takesOver = status.othersBackup && !rule && (status.offer || !status.rules?.length)
  const error = missing ?? save.error?.message ?? permission.error?.message
  return (
    <ModalShell
      title={rule && !alone ? t('Change rule') : t('Photos of this phone')}
      subtitle={given?.title}
      onClose={onClose}
      formId={form}
      primaryLabel={save.isPending ? t('Saving…') : t('Save')}
      primaryDisabled={save.isPending}
    >
      <form id={form} noValidate onSubmit={submit} className="space-y-5">
        {takesOver ? (
          <p className="message">
            {t(
              'Another account backs up this phone at the moment. With this rule, you turn on the backup for your account, and theirs waits until they turn it on again.'
            )}
          </p>
        ) : null}
        {albums.length ? (
          <fieldset>
            <legend className="field-label mb-1">{t('Albums')}</legend>
            {albums.map((album) => {
              const other = takenBy(album)
              return (
                <label key={album.id} className="flex min-h-control items-center gap-3 text-body">
                  <input
                    type="checkbox"
                    checked={chosen.has(album.id)}
                    onChange={() => toggle(album.id)}
                    className="h-4 w-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{album.name}</span>
                    {other ? (
                      <span className="block truncate text-caption text-text-muted">
                        {chosen.has(album.id)
                          ? t('Moves here from “{name}”', { name: ruleTitle(other) })
                          : t('Now in “{name}”', { name: ruleTitle(other) })}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-caption text-text-muted">{formatNumber(album.photos)}</span>
                </label>
              )
            })}
          </fieldset>
        ) : null}
        {given ? null : (
          <div className="space-y-3">
            <Field label={t('Project')}>
              {(field) => (
                <select
                  {...field}
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                >
                  <option value={LIBRARY}>
                    {alone ? t('No project of their own') : t('No project, only back up')}
                  </option>
                  <option value={NEW}>{t('New project…')}</option>
                  {rule?.project && !projects.some(({ id }) => id === rule.project) ? (
                    <option value={rule.project}>{ruleTitle(rule)}</option>
                  ) : null}
                  {projects.map(({ id, title: name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {target === NEW ? (
              <Field label={t('Name of the project')}>
                {(field) => (
                  <input
                    {...field}
                    value={title}
                    maxLength={255}
                    enterKeyHint="done"
                    placeholder={t('Phone photos')}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                )}
              </Field>
            ) : null}
            <p className="field-hint">
              {target !== LIBRARY
                ? t('In a project, you can rate and edit the photos.')
                : alone
                  ? t('The photos go to the project that Arciva has made for them.')
                  : t('The photos go to the library. To rate and edit them, choose a project.')}
            </p>
          </div>
        )}
        <div>
          {alone ? null : (
            <label className="flex min-h-control items-center gap-3 text-body">
              <input
                type="checkbox"
                checked={mobileData}
                onChange={(event) => setMobileData(event.target.checked)}
                className="h-4 w-4 shrink-0 accent-primary"
              />
              {t('Also with mobile data')}
            </label>
          )}
          <label className="flex min-h-control items-center gap-3 text-body">
            <input
              type="checkbox"
              checked={onlyNew}
              onChange={(event) => setOnlyNew(event.target.checked)}
              className="h-4 w-4 shrink-0 accent-primary"
            />
            {rule?.from != null
              ? t('Only photos that came to the phone since {day}', {
                  day: formatDate(rule.from),
                })
              : t('Only new photos from today')}
          </label>
        </div>
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
      </form>
    </ModalShell>
  )
}
