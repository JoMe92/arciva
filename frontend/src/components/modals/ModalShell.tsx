import React, { useRef } from 'react'
import DialogHeader from '../DialogHeader'
import { useAgentShown } from '../../features/agent/agentStore'
import { useDialogFocus } from '../../shared/hooks/useDialogFocus'
import { useReportDialog } from '../../shared/openDialogs'
import { trapTab } from '../../shared/trapTab'
import { t } from '../../shared/i18n'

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
  /**
   * The primary button deletes something that cannot be brought back. Such a question waits for
   * its answer: it covers the assistant, which stays in reach beside every other dialog.
   */
  danger?: boolean
  /** Belongs to the chat of the assistant, so it covers the chat instead of standing beside it. */
  ofAssistant?: boolean
  /**
   * The dialog saves itself, or its answer is given already: it ends with "Done"
   * alone, after what `footerRight` has. Nothing is left that "Cancel" could take back.
   */
  done?: boolean
  headerRight?: React.ReactNode
  /** Stays above the content while it scrolls, such as `SectionNav`. */
  nav?: React.ReactNode
  footerLeft?: React.ReactNode
  footerRight?: React.ReactNode
  /** Takes the whole height and more width, for a grid of photos. */
  wide?: boolean
  /** Has the same room for each of its views, so that it does not jump between them. */
  steady?: boolean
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
  ofAssistant = false,
  done = false,
  headerRight,
  nav,
  footerLeft,
  footerRight,
  wide = false,
  steady = false,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null)

  const covers = danger || ofAssistant
  const chatBeside = useAgentShown() && !covers
  useReportDialog(title, covers, panelRef)
  useDialogFocus(panelRef, covers)

  const renderFooterRight = () => {
    if (done) {
      return (
        <>
          {footerRight}
          {/* Outlined: it starts nothing, the changes are saved already. */}
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            className="btn btn--secondary"
          >
            {t('Done')}
          </button>
        </>
      )
    }
    if (footerRight) return footerRight
    if (!primaryLabel || !(onPrimary || formId)) {
      return (
        <button type="button" onClick={onClose} className="btn btn--secondary">
          {t('Close')}
        </button>
      )
    }
    return (
      <>
        <button type="button" onClick={onClose} className="btn btn--secondary">
          {t('Cancel')}
        </button>
        <button
          type={formId ? 'submit' : 'button'}
          form={formId}
          onClick={onPrimary}
          disabled={primaryDisabled}
          className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`}
        >
          {primaryLabel}
        </button>
      </>
    )
  }

  return (
    <div className="dialog-backdrop z-[72]" data-assistant={covers ? 'covered' : 'beside'}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal={!chatBeside}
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
          assistant={!covers}
          closeLabel={t('Close {title}', { title })}
        />
        {nav}
        <div
          className={`flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 ${steady ? 'flex min-h-82 flex-col short:min-h-0 [&>*]:shrink-0' : 'min-h-0'}`}
        >
          {children}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border,#E1D3B9)] bg-[var(--surface-subtle,#FBF7EF)] px-4 py-3 sm:px-6 sm:py-4">
          {footerLeft ? <div className="flex flex-wrap gap-2 text-sm">{footerLeft}</div> : null}
          <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2 text-sm">
            {renderFooterRight()}
          </div>
        </div>
      </div>
    </div>
  )
}

export default ModalShell
