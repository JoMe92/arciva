import type { GalleryOptions } from '../../shared/api/galleries'
import Section from '../../components/Section'
import Field from '../../components/Field'
import SegmentedChoice from '../../components/SegmentedChoice'
import { t } from '../../shared/i18n'
import { formatDate } from '../../shared/format'
import { GalleryNeed } from './GalleryNeed'

const DAY_MS = 24 * 60 * 60 * 1000
const PERIODS = [7, 30, 90, 365]
/** Long enough for friends and clients, and no link stays open by accident. */
export const USUAL_DAYS = 30
export const MIN_GALLERY_PASSWORD_LENGTH = 8
export type PasswordAction = 'keep' | 'replace' | 'remove'

export const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString()

/** Moved: `formatDate` in `shared/format.ts`. Import it from there in new code. */
export const formatDay = (iso: string) => formatDate(iso)

/** What the owner of a gallery decides, now and later. */
export function GalleryFields({
  options,
  keptEnd,
  audience,
  photoIds,
  passwordChange,
  onHost = false,
  onChange,
}: {
  options: GalleryOptions
  audience?: React.ReactNode
  /** Only for a gallery that already has a password. */
  passwordChange?: {
    action: PasswordAction
    onChange: (action: PasswordAction) => void
    disabled: boolean
  }
  /** Space is short there. */
  onHost?: boolean
  /** Of a new gallery, to say what it needs on the gallery host. */
  photoIds?: string[]
  /** The end that the gallery has already. Undefined for a new one. */
  keptEnd?: string | null
  onChange: (options: GalleryOptions) => void
}) {
  return (
    <div className="@container">
      <Section title={t('Gallery details')}>
        <div className="space-y-4">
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
        </div>
      </Section>
      <Section title={t('Link access')}>
        <div className="space-y-4">
          {audience}
          <Field label={t('The link works')}>
            {(field) => (
              <select
                defaultValue={keptEnd === undefined ? USUAL_DAYS : 'kept'}
                onChange={({ target: { value } }) =>
                  onChange({
                    ...options,
                    expires_at:
                      value === 'kept'
                        ? keptEnd!
                        : value === 'always'
                          ? null
                          : inDays(Number(value)),
                  })
                }
                {...field}
              >
                {keptEnd ? (
                  <option value="kept">
                    {t('until {keptEnd}', { keptEnd: formatDay(keptEnd) })}
                  </option>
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
          {passwordChange ? (
            <SegmentedChoice
              label={t('Password for visitors')}
              labelled
              wraps
              name="gallery-password"
              value={passwordChange.action}
              disabled={passwordChange.disabled}
              onChange={passwordChange.onChange}
              options={[
                { value: 'keep', label: t('Keep') },
                { value: 'replace', label: t('Replace') },
                { value: 'remove', label: t('Remove') },
              ]}
            />
          ) : null}
          {passwordChange?.action === 'remove' ? (
            <p role="alert" className="message message--warning">
              {t(
                'After you save, anyone who can open the link can see the photos without a password.'
              )}
            </p>
          ) : null}
          {!passwordChange || passwordChange.action === 'replace' ? (
            <Field
              label={passwordChange ? t('New password') : t('Password for visitors (optional)')}
              hint={
                passwordChange
                  ? t(
                      'Use at least {min} characters. Spaces at the start and end do not count. Visitors will need the new password to open the gallery.',
                      { min: MIN_GALLERY_PASSWORD_LENGTH }
                    )
                  : t(
                      'Use at least {min} characters, excluding spaces at the start and end. Send the password separately from the link and do not use one of your own.',
                      { min: MIN_GALLERY_PASSWORD_LENGTH }
                    )
              }
            >
              {(field) => (
                <input
                  type={passwordChange ? 'password' : 'text'}
                  autoComplete={passwordChange ? 'new-password' : 'off'}
                  enterKeyHint="done"
                  autoCapitalize="none"
                  spellCheck={false}
                  required={!!passwordChange}
                  disabled={passwordChange?.disabled}
                  minLength={MIN_GALLERY_PASSWORD_LENGTH}
                  maxLength={200}
                  value={options.password ?? ''}
                  onChange={(event) => onChange({ ...options, password: event.target.value })}
                  {...field}
                />
              )}
            </Field>
          ) : null}
        </div>
      </Section>
      <Section
        title={t('Visitor permissions')}
        hint={t(
          'Visitors need no account. They get copies with your edits, without place and camera data. Your originals and all other photos stay private.'
        )}
      >
        <div className="space-y-4">
          <div className="grid items-start gap-1 @lg:grid-cols-2 @lg:gap-4">
            <label className="flex min-h-control items-center gap-2.5 text-body">
              <input
                type="checkbox"
                checked={options.downloads}
                onChange={(event) => onChange({ ...options, downloads: event.target.checked })}
                className="accent-primary"
              />
              {t('Offer a download button')}
            </label>
            <PermissionDetail
              enabled={options.downloads}
              hint={t('Without a download button, visitors can still save the previews they see.')}
            >
              <SegmentedChoice
                label={t('Size of the downloads')}
                labelled
                wraps
                name="gallery-download-size"
                value={options.full_size ? 'full' : 'web'}
                onChange={(size) => onChange({ ...options, full_size: size === 'full' })}
                options={[
                  { value: 'web', label: t('For screens') },
                  { value: 'full', label: t('Full size') },
                ]}
              />
              <div className="grid">
                <p
                  aria-hidden={!!options.full_size}
                  className={`field-hint col-start-1 row-start-1 ${options.full_size ? 'invisible' : ''}`}
                >
                  {t('2048 pixels wide or high.')}
                </p>
                <p
                  aria-hidden={!options.full_size}
                  className={`field-hint col-start-1 row-start-1 ${!options.full_size ? 'invisible' : ''}`}
                >
                  {onHost
                    ? t(
                        'Large photos take longer to upload, and need more space on the gallery host. About 60 fit into 1 GB.'
                      )
                    : t('As large as your photos, with your edits.')}
                </p>
              </div>
            </PermissionDetail>
          </div>
          <div className="grid items-start gap-1 @lg:grid-cols-2 @lg:gap-4">
            <label className="flex min-h-control items-center gap-2.5 text-body">
              <input
                type="checkbox"
                checked={options.selection}
                onChange={(event) => onChange({ ...options, selection: event.target.checked })}
                className="accent-primary"
              />
              {t('Let visitors choose photos')}
            </label>
            <PermissionDetail
              enabled={options.selection}
              hint={t('Visitors can browse the photos without sending you a selection.')}
            >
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
            </PermissionDetail>
          </div>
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
        </div>
      </Section>
      {onHost && photoIds?.length ? (
        <Section title={t('Storage and traffic')}>
          <GalleryNeed
            photoIds={photoIds}
            fullSize={options.downloads && !!options.full_size}
            downloads={options.downloads}
          />
        </Section>
      ) : null}
    </div>
  )
}

/** Keep the row as tall as both states, without leaving an inactive field in the tab order. */
function PermissionDetail({
  enabled,
  hint,
  children,
}: {
  enabled: boolean
  hint: string
  children: React.ReactNode
}) {
  return (
    <div className="grid min-w-0">
      <p
        className={`field-hint col-start-1 row-start-1 ${enabled ? 'invisible' : ''}`}
        aria-hidden={enabled}
      >
        {hint}
      </p>
      <fieldset
        disabled={!enabled}
        aria-hidden={!enabled}
        className={`col-start-1 row-start-1 min-w-0 space-y-1 ${enabled ? '' : 'invisible'}`}
      >
        {children}
      </fieldset>
    </div>
  )
}
