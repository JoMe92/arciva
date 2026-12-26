import type { GalleryOptions } from '../../shared/api/galleries'
import { LOCALE } from '../../shared/language'
import { t } from '../../shared/i18n'

const DAY_MS = 24 * 60 * 60 * 1000
const PERIODS = [7, 30, 90, 365]
/** Long enough for friends and clients, and no link stays open by accident. */
export const USUAL_DAYS = 30

export const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString()

export const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' })

/** What the owner of a gallery decides, now and later. */
export function GalleryFields({
  options,
  keptEnd,
  hasPassword = false,
  onHost = false,
  onChange,
}: {
  options: GalleryOptions
  /** Whether visitors have to enter one already. */
  hasPassword?: boolean
  /** The gallery host can do more than this server. */
  onHost?: boolean
  /** The end that the gallery has already. Undefined for a new one. */
  keptEnd?: string | null
  onChange: (options: GalleryOptions) => void
}) {
  return (
    <div className="space-y-3">
      <label className="field-label">
        {t('Title')}
        <input
          type="text"
          value={options.title}
          maxLength={120}
          required
          onChange={(event) => onChange({ ...options, title: event.target.value })}
          className="field"
        />
      </label>
      {onHost ? (
        <>
          <label className="field-label">
            {t('Your name for the visitors (optional)')}
            <input
              type="text"
              value={options.sender ?? ''}
              maxLength={120}
              onChange={(event) => onChange({ ...options, sender: event.target.value })}
              className="field"
            />
          </label>
          <label className="field-label">
            {t('Text for the visitors (optional)')}
            <textarea
              rows={3}
              value={options.text ?? ''}
              maxLength={2000}
              onChange={(event) => onChange({ ...options, text: event.target.value })}
              className="field"
            />
          </label>
        </>
      ) : null}
      <label className="field-label">
        {t('The link works')}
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
          {keptEnd ? (
            <option value="kept">{t('until {keptEnd}', { keptEnd: formatDay(keptEnd) })}</option>
          ) : null}
          {PERIODS.map((days) => (
            <option key={days} value={days}>
              {keptEnd === undefined
                ? days === 365
                  ? t('for a year')
                  : t('for {days} days', { days })
                : days === 365
                  ? t('for a year from now')
                  : t('for {days} days from now', { days })}
            </option>
          ))}
          <option value={keptEnd === null ? 'kept' : 'always'}>
            {t('until I delete the gallery')}
          </option>
        </select>
      </label>
      {hasPassword && options.password === undefined ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex-1 text-body">{t('Visitors have to enter a password.')}</span>
          <button
            type="button"
            onClick={() => onChange({ ...options, password: '' })}
            className="btn btn--secondary"
          >
            {t('Change or remove')}
          </button>
        </div>
      ) : (
        <label className="field-label">
          {t('Password for visitors (optional)')}
          <input
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            minLength={8}
            maxLength={200}
            value={options.password ?? ''}
            onChange={(event) => onChange({ ...options, password: event.target.value })}
            className="field"
          />
          <span className="field-hint">
            {t(
              'Then the link alone is not enough. Send the password in another way than the link, and do not use one of your own.'
            )}
          </span>
        </label>
      )}
      <label className="flex min-h-control items-center gap-2.5 text-body">
        <input
          type="checkbox"
          checked={options.downloads}
          onChange={(event) => onChange({ ...options, downloads: event.target.checked })}
          className="accent-primary"
        />
        {t('Offer a download button')}
      </label>
      {onHost && options.downloads ? (
        <label className="field-label">
          {t('Size of the downloads')}
          <select
            value={options.full_size ? 'full' : 'web'}
            onChange={({ target }) => onChange({ ...options, full_size: target.value === 'full' })}
            className="field"
          >
            <option value="web">{t('For screens, 2048 pixels')}</option>
            <option value="full">{t('Full size, for printing')}</option>
          </select>
          {options.full_size ? (
            <span className="field-hint">
              {t(
                'Large photos take longer to upload, and need more space on the gallery host. About 60 fit into 1 GB.'
              )}
            </span>
          ) : null}
        </label>
      ) : null}
      <label className="flex min-h-control items-center gap-2.5 text-body">
        <input
          type="checkbox"
          checked={options.selection}
          onChange={(event) => onChange({ ...options, selection: event.target.checked })}
          className="accent-primary"
        />
        {t('Let visitors choose photos')}
      </label>
      {options.selection ? (
        <label className="field-label">
          {t('Number of photos to choose (optional)')}
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={500}
            value={options.selection_limit ?? ''}
            onChange={({ target }) =>
              onChange({ ...options, selection_limit: target.value ? Number(target.value) : null })
            }
            className="field"
          />
          <span className="field-hint">
            {onHost
              ? t('Visitors see it, but can choose more.')
              : t(
                  'Visitors see it, but can choose more. They can also write a note for each photo.'
                )}
          </span>
        </label>
      ) : null}
      {onHost ? (
        <>
          <label className="flex min-h-control items-center gap-2.5 text-body">
            <input
              type="checkbox"
              checked={options.stars ?? false}
              onChange={(event) => onChange({ ...options, stars: event.target.checked })}
              className="accent-primary"
            />
            {t('Let visitors give stars')}
          </label>
          <label className="flex min-h-control items-center gap-2.5 text-body">
            <input
              type="checkbox"
              checked={options.comments_allowed ?? false}
              onChange={(event) => onChange({ ...options, comments_allowed: event.target.checked })}
              className="accent-primary"
            />
            {t('Let visitors write comments and mark places')}
          </label>
        </>
      ) : null}
    </div>
  )
}
