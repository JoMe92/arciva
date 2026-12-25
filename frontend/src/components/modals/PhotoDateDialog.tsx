import { useState, type FormEvent } from 'react'
import type { PhotoDatesChange } from '../../shared/api/hub'
import { captureTime } from '../../shared/captureTime'
import SegmentedChoice from '../SegmentedChoice'
import ModalShell from './ModalShell'
import { LOCALE } from '../../shared/language'
import { t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'

const FORM_ID = 'photo-date-form'
const FIELD =
  'h-11 w-full min-w-0 rounded-[14px] border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 text-[14px]'
const HINT = 'text-[13px] text-[var(--text-muted,#6B645B)]'
const DATE = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })

type Way = 'set' | 'move' | 'file'
const WAYS: { value: Way; label: string }[] = [
  { value: 'set', label: t('Set') },
  { value: 'move', label: t('Move') },
  { value: 'file', label: t('From file') },
]
const UNITS = [
  { name: 'days', label: t('Days'), seconds: 86400, max: 100000 },
  { name: 'hours', label: t('Hours'), seconds: 3600, max: 23 },
  { name: 'minutes', label: t('Minutes'), seconds: 60, max: 59 },
] as const

/** Corrects when photos were taken. */
export default function PhotoDateDialog({
  count,
  takenAt,
  onChange,
  onClose,
}: {
  count: number
  /** Capture date of the photo, or of the first one that has a date. */
  takenAt?: string | null
  /** Rejects with the reason if the dates could not be changed. */
  onChange: (change: PhotoDatesChange) => Promise<void>
  onClose: () => void
}) {
  const known = captureTime(takenAt)
  const [way, setWay] = useState<Way>('set')
  const [day, setDay] = useState(known?.slice(0, 10) ?? '')
  const [time, setTime] = useState(known?.slice(11, 16) ?? '12:00')
  const [earlier, setEarlier] = useState(false)
  const [span, setSpan] = useState({ days: 0, hours: 0, minutes: 0 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const seconds =
    UNITS.reduce((sum, unit) => sum + span[unit.name] * unit.seconds, 0) * (earlier ? -1 : 1)
  const complete = way === 'file' || (way === 'set' ? Boolean(day && time) : seconds !== 0)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !complete) return
    // Saving without a change must not cut off the seconds.
    if (way === 'set' && count === 1 && known?.startsWith(`${day}T${time}`)) return onClose()
    setBusy(true)
    setError(null)
    try {
      await onChange(
        way === 'set'
          ? { taken_at: `${day}T${time}:00` }
          : way === 'move'
            ? { shift_seconds: seconds }
            : { from_file: true }
      )
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('The date could not be changed.'))
      setBusy(false)
    }
  }

  return (
    <ModalShell
      title={t('Capture date')}
      subtitle={count > 1 ? countPhotos(count) : undefined}
      onClose={onClose}
      closeDisabled={busy}
      formId={FORM_ID}
      primaryLabel={busy ? t('Saving…') : t('Save')}
      primaryDisabled={busy || !complete}
    >
      <form id={FORM_ID} onSubmit={submit} className="space-y-4">
        <SegmentedChoice
          label={t('What to do with the date')}
          name="photo-date-way"
          // A single photo without a date has nothing to move.
          options={count > 1 || known ? WAYS : WAYS.filter(({ value }) => value !== 'move')}
          value={way}
          onChange={setWay}
        />
        {way === 'set' ? (
          <>
            <div className="grid max-w-sm grid-cols-[3fr_2fr] gap-3">
              <label className="space-y-1 text-[13px]">
                <span>{t('Date')}</span>
                <input
                  type="date"
                  required
                  min="1000-01-01"
                  max="9998-12-31"
                  value={day}
                  onChange={(event) => setDay(event.target.value)}
                  className={FIELD}
                />
              </label>
              <label className="space-y-1 text-[13px]">
                <span>{t('Time')}</span>
                <input
                  type="time"
                  required
                  value={time}
                  onChange={(event) => setTime(event.target.value)}
                  className={FIELD}
                />
              </label>
            </div>
            {count > 1 ? <p className={HINT}>{t('All photos get the same date.')}</p> : null}
          </>
        ) : way === 'move' ? (
          <>
            <div className="grid max-w-sm grid-cols-2 gap-3 sm:max-w-none sm:grid-cols-4 short:max-w-none short:grid-cols-4">
              <label className="space-y-1 text-[13px]">
                <span>{t('Direction')}</span>
                <select
                  value={earlier ? 'earlier' : 'later'}
                  onChange={(event) => setEarlier(event.target.value === 'earlier')}
                  className={FIELD}
                >
                  <option value="later">{t('Later')}</option>
                  <option value="earlier">{t('Earlier')}</option>
                </select>
              </label>
              {UNITS.map(({ name, label, max }) => (
                <label key={name} className="space-y-1 text-[13px]">
                  <span>{label}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={max}
                    value={span[name] || ''}
                    placeholder="0"
                    onChange={(event) =>
                      setSpan({ ...span, [name]: Math.trunc(Number(event.target.value)) || 0 })
                    }
                    className={FIELD}
                  />
                </label>
              ))}
            </div>
            <p className={HINT} aria-live="polite">
              {known && seconds
                ? t('{value} becomes {value2}.', {
                    value: DATE.format(new Date(known)),
                    value2: moved(known, seconds),
                  })
                : t('For a camera whose clock was wrong. The photos keep their distances.')}
            </p>
          </>
        ) : (
          <p className={HINT}>
            {t(
              'Takes the date that the camera or the scanner stored in the file. If there is none, the capture date is unknown again.'
            )}
          </p>
        )}
        <p className={HINT}>{t('The original files are not changed. Exports get the new date.')}</p>
        {error ? (
          <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
            {error}
          </p>
        ) : null}
      </form>
    </ModalShell>
  )
}

/** Counts as the clock of the camera does, without summer time. */
function moved(date: string, seconds: number): string {
  const time = new Date(new Date(`${date}Z`).getTime() + seconds * 1000)
  return Number.isNaN(time.getTime())
    ? t('another date')
    : DATE.format(new Date(time.toISOString().replace('Z', '')))
}
