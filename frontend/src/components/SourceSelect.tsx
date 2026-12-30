import type { PhotoKind } from '../shared/api/photoKind'
import { canDo } from '../shared/library'
import { useServerCan } from '../shared/hooks/useServerCan'
import { kindIn, needsKinds, NO_PAPERS, type SourceFilter } from '../shared/sourceFilter'
import { t } from '../shared/i18n'

const KINDS = (): [PhotoKind, string][] => [
  ['photo', t('Only photos taken with the phone')],
  ['screenshot', t('Only screenshots')],
  ['document', t('Only documents')],
  ['note', t('Only notes')],
  ['received', t('Only received pictures')],
]

export function sourceLabelOf(source: SourceFilter) {
  const kind = kindIn(source)
  if (kind) return new Map(KINDS()).get(kind)!
  if (source === 'unknown') return t('Only photos of unknown origin')
  if (source === NO_PAPERS)
    return canDo('server') ? t('Without screenshots and documents') : t('Without screenshots')
  return source === 'phone' ? t('Only phone photos') : t('Without phone photos')
}

/** Whether photos of the backup of a phone are shown, and which kind of them. */
export default function SourceSelect({
  value,
  onChange,
  label,
  ...control
}: {
  value: SourceFilter
  onChange: (source: SourceFilter) => void
  id?: string
  className?: string
  /** Only if no text beside it says what it is. */
  label?: string
}) {
  const canKinds = useServerCan('photo-kinds')
  // All photos are of the phone, and it only knows screenshots, by their album.
  const alone = !canDo('server')
  return (
    <select
      {...control}
      aria-label={label}
      value={value ?? ''}
      onChange={(event) => onChange((event.target.value || undefined) as SourceFilter)}
    >
      <option value="">{alone ? t('All kinds of photos') : t('With phone photos')}</option>
      {alone ? null : <option value="not-phone">{sourceLabelOf('not-phone')}</option>}
      {alone || canKinds || needsKinds(value) ? (
        <option value={NO_PAPERS}>{sourceLabelOf(NO_PAPERS)}</option>
      ) : null}
      {alone ? null : <option value="phone">{sourceLabelOf('phone')}</option>}
      {alone || canKinds || kindIn(value)
        ? KINDS()
            .filter(([kind]) => !alone || kind === 'screenshot')
            .map(([kind, name]) => (
              <option key={kind} value={`phone:${kind}`}>
                {name}
              </option>
            ))
        : null}
      {/* The view to sort out leads here. Most libraries have no such photo. */}
      {value === 'unknown' ? <option value="unknown">{sourceLabelOf('unknown')}</option> : null}
    </select>
  )
}
