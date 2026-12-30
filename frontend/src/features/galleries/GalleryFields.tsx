import type { GalleryOptions } from '../../shared/api/galleries'
import Field from '../../components/Field'
import SegmentedChoice from '../../components/SegmentedChoice'
import { t } from '../../shared/i18n'
import { formatDate } from '../../shared/format'
import { GalleryNeed } from './GalleryNeed'

const DAY_MS = 24 * 60 * 60 * 1000
const PERIODS = [7, 30, 90, 365]
/** Long enough for friends and clients, and no link stays open by accident. */
export const USUAL_DAYS = 30

export const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString()

/** Moved: `formatDate` in `shared/format.ts`. Import it from there in new code. */
export const formatDay = (iso: string) => formatDate(iso)

/** What the owner of a gallery decides, now and later. */
export function GalleryFields({
  options,
  keptEnd,
  photoIds,
  hasPassword = false,
  onHost = false,
  onChange,
}: {
  options: GalleryOptions
  /** Whether visitors have to enter one already. */
  hasPassword?: boolean
  /** Space is short there. */
  onHost?: boolean
  /** Of a new gallery, to say what it needs on the gallery host. */
  photoIds?: string[]
  /** The end that the gallery has already. Undefined for a new one. */
  keptEnd?: string | null
  onChange: (options: GalleryOptions) => void
}) {
  return (
    <div className="space-y-3">
      <Field label={t('Title')}>
        {(field) => (
          <input
            type="text"
            value={options.title}
            maxLength={120}
            required
            onChange={(event) => onChange({ ...options, title: event.target.value })}
            {...field}
          />
        )}
      </Field>
      <Field label={t('Your name for the visitors (optional)')}>
        {(field) => (
          <input
            type="text"
            value={options.sender ?? ''}
            maxLength={120}
            onChange={(event) => onChange({ ...options, sender: event.target.value })}
            {...field}
          />
        )}
      </Field>
      <Field label={t('Text for the visitors (optional)')}>
        {(field) => (
          <textarea
            rows={3}
            value={options.text ?? ''}
            maxLength={2000}
            onChange={(event) => onChange({ ...options, text: event.target.value })}
            {...field}
          />
        )}
      </Field>
      <Field label={t('The link works')}>
        {(field) => (
          <select
            defaultValue={keptEnd === undefined ? USUAL_DAYS : 'kept'}
            onChange={({ target: { value } }) =>
              onChange({
                ...options,
                expires_at:
                  value === 'kept' ? keptEnd! : value === 'always' ? null : inDays(Number(value)),
              })
            }
            {...field}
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
        )}
      </Field>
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
        <Field
          label={t('Password for visitors (optional)')}
          hint={t(
            'Then the link alone is not enough. Send the password in another way than the link, and do not use one of your own.'
          )}
        >
          {(field) => (
            <input
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              minLength={8}
              maxLength={200}
              value={options.password ?? ''}
              onChange={(event) => onChange({ ...options, password: event.target.value })}
              {...field}
            />
          )}
        </Field>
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
      {options.downloads ? (
        <div className="space-y-1">
          <SegmentedChoice
            label={t('Size of the downloads')}
            labelled
            name="gallery-download-size"
            value={options.full_size ? 'full' : 'web'}
            onChange={(size) => onChange({ ...options, full_size: size === 'full' })}
            options={[
              { value: 'web', label: t('For screens') },
              { value: 'full', label: t('Full size') },
            ]}
          />
          <p className="field-hint">
            {options.full_size
              ? onHost
                ? t(
                    'Large photos take longer to upload, and need more space on the gallery host. About 60 fit into 1 GB.'
                  )
                : t('As large as your photos, with your edits.')
              : t('2048 pixels wide or high.')}
          </p>
        </div>
      ) : null}
      {onHost && photoIds?.length ? (
        <GalleryNeed
          photoIds={photoIds}
          fullSize={options.downloads && !!options.full_size}
          downloads={options.downloads}
        />
      ) : null}
      <label className="flex min-h-control items-center gap-2.5 text-body">
        <input
          type="checkbox"
          checked={options.selection}
          onChange={({ target: { checked } }) =>
            onChange({
              ...options,
              selection: checked,
              // Whoever chooses photos mostly has wishes for them, too.
              comments_allowed: checked || options.comments_allowed,
            })
          }
          className="accent-primary"
        />
        {t('Let visitors choose photos')}
      </label>
      {options.selection ? (
        <Field
          label={t('Number of photos to choose (optional)')}
          hint={t('Visitors see it, but can choose more.')}
        >
          {(field) => (
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={500}
              value={options.selection_limit ?? ''}
              onChange={({ target }) =>
                onChange({
                  ...options,
                  selection_limit: target.value ? Number(target.value) : null,
                })
              }
              {...field}
            />
          )}
        </Field>
      ) : null}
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
      {options.stars || options.comments_allowed ? (
        <p className="field-hint">
          {t(
            'Find ratings and comments under Client feedback in the project or library. Visitors can leave feedback without sending a selection.'
          )}
        </p>
      ) : null}
    </div>
  )
}
