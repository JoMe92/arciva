import type { SourceFilter } from '../shared/sourceFilter'
import { t } from '../shared/i18n'

export const sourceLabelOf = (source: SourceFilter) =>
  source === 'phone' ? t('Only phone photos') : t('Without phone photos')

/** Whether photos of the backup of a phone are shown. */
export default function SourceSelect({
  value,
  onChange,
  className,
  label,
}: {
  value: SourceFilter
  onChange: (source: SourceFilter) => void
  className?: string
  /** Only if no text beside it says what it is. */
  label?: string
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ''}
      onChange={(event) => onChange((event.target.value || undefined) as SourceFilter)}
      className={className}
    >
      <option value="">{t('With phone photos')}</option>
      <option value="not-phone">{sourceLabelOf('not-phone')}</option>
      <option value="phone">{sourceLabelOf('phone')}</option>
    </select>
  )
}
