import type { PhotoOrder } from '../../../shared/api/assets'
import { PHOTO_ORDERS, type PhotoFinder } from '../photoFinder'
import { t } from '../../../shared/i18n'

function SortIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 5v14M4.500 15.500 8 19l3.500-3.500M16 19V5M12.500 8.500 16 5l3.500 3.500" />
    </svg>
  )
}

/** In which order the photos of a project are. Above the photos, as it hides none of them. */
export default function SortSelect({
  finder: { order, setOrder },
  compact = false,
}: {
  finder: Pick<PhotoFinder, 'order' | 'setOrder'>
  /** One word below the icon, for a row of a phone that is shared with buttons. */
  compact?: boolean
}) {
  const { label, short } = PHOTO_ORDERS.find(({ value }) => value === order) ?? {}
  return (
    <label
      title={t('Sort: {label}', { label })}
      className={`relative inline-flex flex-shrink-0 items-center justify-center font-semibold text-text focus-within:outline focus-within:outline-2 focus-within:outline-focus hover:bg-surface-hover ${
        compact
          ? // As wide for every order, so that nothing beside it moves.
            'min-h-control w-14 flex-col gap-0.5 rounded-item py-1 text-[0.6875rem] leading-none'
          : 'h-control gap-1.5 rounded-full px-3 text-[13px] lg:h-8'
      }`}
    >
      <SortIcon className="h-4 w-4" />
      <span aria-hidden="true">{compact ? short : label}</span>
      {/* The list of the system lies over it, which phones show in their own way. */}
      <select
        aria-label={t('Sort', undefined, 'the order')}
        value={order}
        onChange={(event) => setOrder(event.target.value as PhotoOrder)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        {PHOTO_ORDERS.map(({ value, label: name }) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Says that the photos kept their order. */
export function SortProblem({ finder }: { finder: Pick<PhotoFinder, 'orderFailed'> }) {
  return finder.orderFailed ? (
    <p role="alert" className="field-error px-3 pb-1">
      {t('The order could not be changed. Please try again.')}
    </p>
  ) : null
}
