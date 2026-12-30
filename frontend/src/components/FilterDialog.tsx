import type { ReactNode } from 'react'
import { OverlayDialog } from '../features/workspace/components/Common'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { t } from '../shared/i18n'

/** Changes apply as they are made. Keep the way back to the results in sight. */
export default function FilterDialog({
  id,
  anchorRect,
  showLabel,
  onClose,
  onClear,
  clearLabel = t('Clear filters'),
  embedded = false,
  className,
  children,
}: {
  id?: string
  anchorRect?: DOMRect | null
  showLabel: string
  onClose: () => void
  onClear?: () => void
  clearLabel?: string
  /** The photo picker is already a dialog. */
  embedded?: boolean
  className?: string
  children: ReactNode
}) {
  const { short } = useCompactLayout()
  const show = (
    <button type="button" onClick={onClose} className="btn btn--primary px-2">
      {showLabel}
    </button>
  )
  const clear = (
    <button type="button" onClick={onClear} disabled={!onClear} className="btn btn--plain px-2">
      {clearLabel}
    </button>
  )
  const actions = (
    <div className="grid grid-cols-2 gap-2 large-letters:grid-cols-1">
      {clear}
      {show}
    </div>
  )
  if (embedded) {
    return (
      <div className="min-h-0 overflow-y-auto">
        <div className={className}>{children}</div>
        {actions}
      </div>
    )
  }
  return (
    <OverlayDialog
      id={id}
      title={t('Filters')}
      onClose={onClose}
      anchorRect={anchorRect}
      headerAction={short ? show : undefined}
      footer={short ? undefined : actions}
    >
      <div className={className}>{children}</div>
      {short ? clear : null}
    </OverlayDialog>
  )
}
