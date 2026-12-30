import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useScrollEdges } from '../shared/hooks/useScrollEdges'
import { FilterIcon } from '../features/workspace/components/icons'
import { t } from '../shared/i18n'

export type ActiveFilter = {
  /** What the user chose, for example "3 stars and up". */
  label: string
  onRemove: () => void
}

type FilterTrigger = RefObject<HTMLElement | null>

/** Return to the filter button before the reset action disappears (KEY-13). */
export function clearAndFocus(triggerRef: FilterTrigger, clear: () => void) {
  triggerRef.current?.focus()
  clear()
}

/**
 * Says above a list that filters leave something out, so that nobody forgets them.
 * Removes one of them or all. Shows nothing without filters.
 */
export default function ActiveFilters({
  triggerRef,
  filters,
  summary,
  onClear,
  action,
  inRow = false,
  className = '',
}: {
  /** The button or disclosure that remains when the last filter goes. */
  triggerRef: FilterTrigger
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
  const edges = useScrollEdges<HTMLDivElement>()
  // Resolve the neighbor after the row shrinks. Removing a gallery can also remove its visitor.
  const neighbor = useRef<{ row: HTMLElement; index: number } | null>(null)
  // The host can remove the entire row when the last two filters go together.
  useLayoutEffect(
    () => () => {
      if (neighbor.current) triggerRef.current?.focus()
    },
    [triggerRef]
  )
  useLayoutEffect(() => {
    if (!neighbor.current) return
    const { row, index } = neighbor.current
    neighbor.current = null
    const next = row.children.item(index) ?? row.lastElementChild
    if (next instanceof HTMLButtonElement && next.isConnected) next.focus()
    else triggerRef.current?.focus()
  }, [filters, triggerRef])
  if (!filters.length) return null
  return (
    <div
      role="group"
      aria-label={t('Active filters')}
      className={`@container flex items-center gap-2 text-footnote text-text ${
        inRow
          ? 'min-w-40 flex-1 basis-0 rounded-full bg-surface-muted pl-3'
          : 'shrink-0 flex-wrap rounded-card border border-primary bg-surface-muted py-1 pl-3 pr-1 large-letters:gap-1 large-letters:p-1'
      } ${className}`}
    >
      <FilterIcon className="h-4 w-4 shrink-0 @max-[22rem]:hidden" aria-hidden="true" />
      {summary ? (
        <span
          title={summary}
          className="max-w-[40%] shrink-0 truncate font-semibold @max-[22rem]:max-w-full @max-[22rem]:basis-full @max-[22rem]:px-1"
        >
          {summary}
        </span>
      ) : null}
      {/* Keep the chips on one line. The count can sit above them at large text sizes. */}
      <div
        ref={edges}
        className={`scrolls-on flex min-w-0 flex-1 gap-2 overflow-x-auto ${inRow ? 'px-1' : 'p-1 lg:flex-wrap'}`}
      >
        {filters.map(({ label, onRemove }, index) => (
          <button
            key={label}
            type="button"
            aria-label={t('Remove filter: {label}', { label })}
            title={t('Remove filter: {label}', { label })}
            onClick={({ currentTarget }) => {
              const row = currentTarget.parentElement
              if (row && filters.length > 1) neighbor.current = { row, index }
              else triggerRef.current?.focus()
              onRemove()
            }}
            className="btn btn--secondary btn--compact whitespace-nowrap @max-[22rem]:gap-1 @max-[22rem]:px-2"
          >
            <span className="max-w-48 truncate">{label}</span>
            <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
      {action}
      <button
        type="button"
        onClick={() => clearAndFocus(triggerRef, onClear)}
        title={t('Clear all')}
        className="btn btn--plain btn--compact whitespace-nowrap @max-[22rem]:px-2 @max-[17rem]:min-w-control @max-[17rem]:px-0"
      >
        <span className="@max-[17rem]:sr-only">{t('Clear all')}</span>
        <span aria-hidden="true" className="hidden items-center gap-1 @max-[17rem]:inline-flex">
          {t('All')} <span className="text-headline">×</span>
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
