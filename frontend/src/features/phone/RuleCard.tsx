import { useState } from 'react'
import { Link } from 'react-router-dom'
import Disclosure from '../../components/Disclosure'
import StateSign from '../../components/StateSign'
import {
  removeRule,
  runBackup,
  type BackupAlbum,
  type BackupRule,
  type BackupStatus,
} from '../../shared/backup'
import { countPhotos as photos } from '../../shared/countPhotos'
import { formatBytes, formatDateTime, formatNumber } from '../../shared/format'
import { t } from '../../shared/i18n'
import RuleDialog from './RuleDialog'
import { useBackupChange } from './useBackup'
import { ruleTitle, waitsHint, waitsText } from './waits'

/** From here on, a backup takes long enough to say so. */
const LARGE_BYTES = 20e9
const SHOWN = 20

/** One rule of the backup, and how far it is. */
export default function RuleCard({
  rule,
  albums,
  status,
}: {
  rule: BackupRule
  albums: BackupAlbum[]
  status: BackupStatus
}) {
  const [editing, setEditing] = useState(false)
  const change = useBackupChange()
  const names = albums.filter(({ id }) => rule.albums.includes(id)).map(({ name }) => name)
  const title = ruleTitle(rule)
  const hint = waitsHint(rule.waitsFor)
  const share = rule.photos ? rule.done / rule.photos : 0
  return (
    <section
      aria-label={title}
      className="space-y-3 rounded-card border border-border bg-surface p-4"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-subhead">
            {rule.project && !rule.projectGone ? (
              <Link to={`/projects/${rule.project}`}>{title}</Link>
            ) : (
              title
            )}
          </h2>
          <p className="text-footnote text-text-muted">
            {names.length ? names.join(', ') : t('No album')} ·{' '}
            {rule.mobileData ? t('Wi-Fi and mobile data') : t('Wi-Fi only')}
          </p>
        </div>
        <button
          type="button"
          className="btn btn--secondary btn--compact"
          onClick={() => setEditing(true)}
        >
          {t('Change')}
        </button>
      </div>

      <div className="space-y-1.5 text-body">
        <p>
          {rule.photos
            ? t('{done} of {all} backed up.', {
                done: formatNumber(rule.done),
                all: photos(rule.photos),
              })
            : t('There are no photos in the chosen albums.')}
        </p>
        {rule.waiting ? (
          <>
            <progress value={share} aria-label={t('Backed up: {name}', { name: title })} />
            <p className="text-text-muted">
              {rule.waitsFor ? waitsText(rule.waitsFor) : t('Waiting')}: {photos(rule.waiting)},{' '}
              {formatBytes(rule.waitingBytes)}
            </p>
          </>
        ) : rule.waitsFor ? (
          <p className="text-text-muted">{waitsText(rule.waitsFor)}</p>
        ) : null}
        {hint ? <p className="text-footnote text-text-muted">{hint}</p> : null}
        {rule.lastAt ? (
          <p className="text-text-muted">
            {t('Last photo: {time}', { time: formatDateTime(rule.lastAt) })}
          </p>
        ) : null}
        {rule.leftOut ? (
          <p className="text-text-muted">
            {t('{photos} left out, because they came to the phone before.', {
              photos: photos(rule.leftOut),
            })}
          </p>
        ) : null}
      </div>

      {rule.waitingBytes > LARGE_BYTES ? (
        <p className="message">
          {t('A backup of this size takes several days, or one evening if you leave Arciva open.')}
        </p>
      ) : null}
      {rule.projectGone ? (
        <p className="message message--warning">
          {t(
            'The project of this rule was deleted. New photos go to the library. Choose another project to rate and edit them.'
          )}
        </p>
      ) : null}
      {rule.failed.length ? (
        <Disclosure
          bare
          title={
            <StateSign
              tone="warning"
              word={t('{value} could not be backed up', { value: photos(rule.failed.length) })}
            />
          }
        >
          <ul className="space-y-1 break-words text-footnote">
            {rule.failed.slice(0, SHOWN).map(({ name, reason }, index) => (
              <li key={index}>
                {name}: {reason}
              </li>
            ))}
          </ul>
        </Disclosure>
      ) : null}
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {rule.waiting || rule.failed.length ? (
          <button
            type="button"
            className="btn btn--secondary btn--compact"
            disabled={change.isPending || !status.enabled}
            onClick={() => change.mutate(() => runBackup(rule.id))}
          >
            {rule.waiting ? t('Back up now') : t('Try again')}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn--plain btn--compact"
          disabled={change.isPending}
          title={t('Nothing is deleted on the phone or on the server.')}
          onClick={() => change.mutate(() => removeRule(rule.id))}
        >
          {t('Remove rule')}
        </button>
      </div>
      {editing ? (
        <RuleDialog status={status} rule={rule} onClose={() => setEditing(false)} />
      ) : null}
    </section>
  )
}
