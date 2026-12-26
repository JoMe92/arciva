import type { ReactNode } from 'react'
import { t } from '../shared/i18n'

/**
 * Asks before something is deleted for good, where no dialog asks: in a panel,
 * or in the content of a dialog that is about something else.
 */
export default function DeleteQuestion({
  children,
  deleteLabel,
  deleteName,
  busy = false,
  onDelete,
  onKeep,
  noFocus = false,
  className = '',
}: {
  /** What is lost, in one sentence. */
  children: ReactNode
  /** A verb with its object: "Delete the music". */
  deleteLabel: string
  /** For screen readers, where the label alone does not say what is deleted. */
  deleteName?: string
  busy?: boolean
  onDelete: () => void
  onKeep: () => void
  /** Only for the gallery, which shows it without a question. */
  noFocus?: boolean
  className?: string
}) {
  return (
    <div
      // Below a long list, nobody would see the question.
      ref={(element) => {
        if (!noFocus) element?.scrollIntoView?.({ block: 'nearest' })
      }}
      role="alert"
      className={`message message--warning space-y-2 ${className}`}
    >
      <p>{children}</p>
      <div className="flex flex-wrap justify-end gap-2">
        {/* The way out has the focus, so that Enter never deletes. */}
        <button
          type="button"
          autoFocus={!noFocus}
          onClick={onKeep}
          disabled={busy}
          className="btn btn--secondary btn--compact"
        >
          {t('Keep')}
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          aria-label={deleteName}
          className="btn btn--danger-plain btn--compact"
        >
          {deleteLabel}
        </button>
      </div>
    </div>
  )
}
