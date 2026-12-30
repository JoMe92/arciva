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
  inRow = false,
  className = '',
}: {
  filters: ActiveFilter[]
  /** What is left, for example "4 of 23 photos". Left out where the row says it already. */
  summary?: string
  onClear: () => void
  /** What else can be done with these filters. */
  action?: ReactNode
  /** In a row that is there without filters as well, so that nothing below it moves. */
  inRow?: boolean
  className?: string
}) {
  const clearRef = useRef<HTMLButtonElement>(null)
  if (!filters.length) return null
  return (
    <div
      role="group"
      aria-label={t('Active filters')}
      className={`@container/filters flex items-center gap-2 text-footnote text-text ${
        inRow
          ? 'min-w-40 flex-1 basis-0 rounded-full bg-surface-muted pl-3'
          : 'shrink-0 rounded-card border border-primary bg-surface-muted py-1 pl-3 pr-1'
      } ${className}`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto p-1 @lg/filters:contents">
        <FilterIcon className="h-4 w-4 shrink-0 @max-lg/filters:hidden" aria-hidden="true" />
        {summary ? (
          <span className="max-w-[40%] shrink-0 truncate font-semibold @max-lg/filters:max-w-none">
            {summary}
          </span>
        ) : null}
        {/* One line on a phone, however many filters there are. */}
        <div
          className={`flex min-w-0 flex-1 gap-2 overflow-x-auto @max-lg/filters:contents ${inRow ? 'no-scrollbar px-1' : 'p-1 @3xl/filters:flex-wrap'}`}
        >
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
              className="btn btn--secondary btn--compact whitespace-nowrap @max-3xl/filters:max-w-none"
            >
              <span className="max-w-48 truncate">{label}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      </div>
      {action}
      <button
        ref={clearRef}
        type="button"
        onClick={onClear}
        aria-label={t('Clear all')}
        title={t('Clear all')}
        className="btn btn--plain btn--compact whitespace-nowrap @max-lg/filters:w-control @max-lg/filters:px-0"
      >
        <span className="@max-lg/filters:hidden">{t('Clear all')}</span>
        <span aria-hidden="true" className="text-headline @lg/filters:hidden">
          ×
        </span>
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
