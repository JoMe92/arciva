import React, { useEffect, useRef, useState } from 'react'
import DialogHeader from '../DialogHeader'
import { trapTab } from '../../shared/trapTab'

export interface ModalShellProps {
  title: string
  subtitle?: string
  onClose: () => void
  closeDisabled?: boolean
  onPrimary?: () => void
  /** The primary button submits this form instead of calling `onPrimary`. */
  formId?: string
  primaryLabel?: string
  primaryDisabled?: boolean
  /** The primary button deletes something that cannot be brought back. */
  danger?: boolean
  headerRight?: React.ReactNode
  footerLeft?: React.ReactNode
  footerRight?: React.ReactNode
  /** Takes the whole height and more width, for a grid of photos. */
  wide?: boolean
  children: React.ReactNode
}

/**
 * Provides a consistent shell for modal dialogues with a fixed header,
 * scrollable body and dedicated footer. Parents can pass their own
 * footer controls or rely on the default cancel/primary pair.
 */
const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  onClose,
  closeDisabled,
  onPrimary,
  formId,
  primaryLabel,
  primaryDisabled,
  danger = false,
  headerRight,
  footerLeft,
  footerRight,
  wide = false,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null)

  // Read before a field of the dialog takes the focus on its own.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  // Focus moves into the dialog and back to where it was afterwards.
  useEffect(() => {
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus()
    return () => opener?.focus({ preventScroll: true })
  }, [opener])
  // A focused button that gets disabled while saving drops the focus, and with it Escape.
  useEffect(() => {
    if (document.activeElement === document.body) panelRef.current?.focus({ preventScroll: true })
  })

  const renderFooterRight = () => {
    if (footerRight) return footerRight
    if (!primaryLabel || !(onPrimary || formId)) {
      return (
        <button
          type="button"
          onClick={onClose}
          className="h-11 rounded-full border border-[var(--border,#E1D3B9)] px-5 text-[14px]"
        >
          Close
        </button>
      )
    }
    return (
      <>
        <button
          type="button"
          onClick={onClose}
          className="h-11 rounded-full border border-[var(--border,#E1D3B9)] px-5 text-[14px]"
        >
          Cancel
        </button>
        <button
          type={formId ? 'submit' : 'button'}
          form={formId}
          onClick={onPrimary}
          disabled={primaryDisabled}
          className={`h-11 rounded-full px-5 text-[14px] transition-colors ${
            primaryDisabled
              ? 'cursor-not-allowed border border-[var(--border,#E1D3B9)] bg-[var(--border,#E1D3B9)] text-[var(--text-muted,#6B645B)]'
              : danger
                ? 'border border-danger-fill bg-danger-fill text-white hover:opacity-90'
                : 'border border-[var(--primary,#A56A4A)] bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)]'
          }`}
        >
          {primaryLabel}
        </button>
      </>
    )
  }

  return (
    <div className="dialog-backdrop z-[72]">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(event) => {
          trapTab(event, panelRef.current)
          if (event.key !== 'Escape' || closeDisabled) return
          event.stopPropagation()
          onClose()
        }}
        className={`dialog-panel w-full shadow-2xl outline-none ${wide ? 'h-[94dvh] lg:h-[min(90dvh,820px)] lg:max-w-6xl' : 'max-w-2xl'}`}
      >
        <DialogHeader
          title={title}
          subtitle={subtitle}
          onClose={onClose}
          actions={headerRight}
          closeDisabled={closeDisabled}
          closeLabel={`Close ${title}`}
        />
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border,#E1D3B9)] bg-[var(--surface-subtle,#FBF7EF)] px-4 py-3 sm:px-6 sm:py-4">
          {footerLeft ? <div className="flex flex-wrap gap-2 text-sm">{footerLeft}</div> : null}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 text-sm">
            {renderFooterRight()}
          </div>
        </div>
      </div>
    </div>
  )
}

export default ModalShell
