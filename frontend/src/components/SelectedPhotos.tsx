import type { ReactNode } from 'react'
import ActionBar, { type BarAction } from './ActionBar'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { formatNumber } from '../shared/format'
import { t } from '../shared/i18n'

export type SelectedAction = BarAction & {
  /** The one filled button of the page. */
  main?: boolean
}

type Selected = {
  /** How many photos are selected. */
  count: number
  actions: SelectedAction[]
  disabled: boolean
  onClear?: () => void
}

export const SelectedCount = ({ count, className = '' }: { count: number; className?: string }) => (
  <p aria-live="polite" className={`whitespace-nowrap text-body font-semibold ${className}`}>
    {count ? t('{value} selected', { value: formatNumber(count) }) : null}
  </p>
)

const Clear = ({ disabled, onClear }: Pick<Selected, 'disabled' | 'onClear'>) =>
  onClear ? (
    <button
      type="button"
      disabled={disabled}
      onClick={onClear}
      className="btn btn--plain btn--compact"
    >
      {t('Clear')}
    </button>
  ) : null

/**
 * The top of a page whose photos can be selected. It stays while the photos scroll, and on a
 * desktop it has the number of selected ones beside what is done with them.
 */
export function SelectedAtTop({
  children,
  count,
  actions,
  disabled,
  onClear,
}: Selected & { children: ReactNode }) {
  const { compact } = useCompactLayout()
  if (compact) return children
  return (
    // As high as its buttons from the start, so that nothing moves when they appear.
    <div className="sticky top-0 z-10 -mx-6 -mt-6 flex min-h-20 flex-wrap items-center gap-2 bg-surface-subtle px-6 py-4">
      <div className="min-w-52 flex-1">{children}</div>
      <SelectedCount count={count} className="mr-1" />
      {count ? (
        <>
          <Clear disabled={disabled} onClear={onClear} />
          {actions.map(({ key, label, onSelect, danger, main }) => (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={onSelect}
              className={`btn btn--compact ${
                danger ? 'btn--danger-plain' : main ? 'btn--primary' : 'btn--secondary'
              }`}
            >
              {label}
            </button>
          ))}
        </>
      ) : null}
    </div>
  )
}

/** The same on a phone, in place of the navigation. */
export function SelectedAtBottom({ count, actions, disabled, onClear }: Selected) {
  const { compact, short } = useCompactLayout()
  if (!compact || !count) return null
  return (
    <div className="flex-shrink-0 border-t border-border bg-surface">
      <div className="safe-x">
        <div
          className={`flex min-h-control items-center justify-between gap-2 pl-4 pr-1 ${
            short ? 'safe-bottom' : ''
          }`}
        >
          <SelectedCount count={count} />
          <Clear disabled={disabled} onClear={onClear} />
        </div>
      </div>
      <ActionBar
        actions={actions}
        disabled={disabled}
        rail={short}
        className={short ? 'nav-rail' : ''}
      />
    </div>
  )
}
