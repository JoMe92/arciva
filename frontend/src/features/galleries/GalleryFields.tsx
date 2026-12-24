import type { GalleryOptions } from '../../shared/api/galleries'

const DAY_MS = 24 * 60 * 60 * 1000
const PERIODS = [7, 30, 90, 365]
/** Long enough for friends and clients, and no link stays open by accident. */
export const USUAL_DAYS = 30

export const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString()

export const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

/** What the owner of a gallery decides, now and later. */
export function GalleryFields({
  options,
  keptEnd,
  onChange,
}: {
  options: GalleryOptions
  /** The end that the gallery has already. Undefined for a new one. */
  keptEnd?: string | null
  onChange: (options: GalleryOptions) => void
}) {
  return (
    <div className="space-y-3">
      <label className="field-label">
        Title
        <input
          type="text"
          value={options.title}
          maxLength={120}
          required
          onChange={(event) => onChange({ ...options, title: event.target.value })}
          className="field"
        />
      </label>
      <label className="field-label">
        The link works
        <select
          defaultValue={keptEnd === undefined ? USUAL_DAYS : 'kept'}
          onChange={({ target: { value } }) =>
            onChange({
              ...options,
              expires_at:
                value === 'kept' ? keptEnd! : value === 'always' ? null : inDays(Number(value)),
            })
          }
          className="field"
        >
          {keptEnd ? <option value="kept">until {formatDay(keptEnd)}</option> : null}
          {PERIODS.map((days) => (
            <option key={days} value={days}>
              {days === 365 ? 'for a year' : `for ${days} days`}
              {keptEnd === undefined ? '' : ' from now'}
            </option>
          ))}
          <option value={keptEnd === null ? 'kept' : 'always'}>until I delete the gallery</option>
        </select>
      </label>
      <label className="flex min-h-control items-center gap-2.5 text-body">
        <input
          type="checkbox"
          checked={options.downloads}
          onChange={(event) => onChange({ ...options, downloads: event.target.checked })}
          className="accent-primary"
        />
        Offer a download button
      </label>
    </div>
  )
}
