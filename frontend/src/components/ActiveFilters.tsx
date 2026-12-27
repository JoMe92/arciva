import { useRef, type ReactNode } from 'react'
import { FilterIcon } from '../features/workspace/components/icons'
import { t } from '../shared/i18n'

export type ActiveFilter = {
  /** What the user chose, for example "3 stars and up". */
  label: string
  onRemove: () => void
}

/**
 * Says above a list that filters leave something out, so that nobody forgets them.
 * Removes one of them or all. Shows nothing without filters.
 */
export default function ActiveFilters({
  filters,
  summary,
  onClear,
  action,
  className = '',
}: {
  filters: ActiveFilter[]
  /** What is left, for example "4 of 23 photos". */
  summary: string
  onClear: () => void
  /** What else can be done with these filters. */
  action?: ReactNode
  className?: string
}) {
  const clearRef = useRef<HTMLButtonElement>(null)
  if (!filters.length) return null
  return (
    <div
      role="group"
      aria-label={t('Active filters')}
      className={`flex shrink-0 items-center gap-2 rounded-card border border-primary bg-surface-muted py-1 pl-3 pr-1 text-footnote text-text ${className}`}
    >
      <FilterIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="max-w-[40%] shrink-0 truncate font-semibold">{summary}</span>
      {/* One line on a phone, however many filters there are. */}
      <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto p-1 lg:flex-wrap">
        {filters.map(({ label, onRemove }) => (
          <button
            key={label}
            type="button"
            aria-label={t('Remove filter: {label}', { label })}
            title={t('Remove filter: {label}', { label })}
            onClick={() => {
              // This button is about to disappear.
              clearRef.current?.focus()
              onRemove()
            }}
            className="btn btn--secondary btn--compact whitespace-nowrap"
          >
            <span className="max-w-48 truncate">{label}</span>
            <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
      {action}
      <button
        ref={clearRef}
        type="button"
        onClick={onClear}
        className="btn btn--plain btn--compact whitespace-nowrap"
      >
        {t('Clear all')}
      </button>
    </div>
  )
}

/** The same for a phone on its side, which has no height for another row. */
export function ClearFiltersButton({ onClear }: { onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={t('Clear all')}
      title={t('Clear all')}
      className="icon-button text-headline"
    >
      <span aria-hidden="true">×</span>
    </button>
  )
}
