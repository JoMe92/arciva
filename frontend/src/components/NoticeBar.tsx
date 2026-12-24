import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'

const VISIBLE_MS = 6000

/** A short message above the page that offers to undo what just happened. */
export default function NoticeBar({
  notice,
  onUndo,
  actionLabel = 'Undo',
  onClose,
}: {
  /** The time starts again with every new object. */
  notice: { message: string }
  onUndo?: () => void
  /** For another action than undo. */
  actionLabel?: string
  onClose: () => void
}) {
  useEffect(() => {
    const timer = setTimeout(onClose, VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [notice, onClose])

  return createPortal(
    <div
      role="status"
      className="beside-agent fixed inset-x-4 bottom-[7.5rem] short:bottom-16 z-[75] mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-[var(--text,#1F1E1B)] px-4 py-2 text-sm text-[var(--surface,#FFFFFF)] shadow-xl lg:bottom-8"
    >
      <span className="flex-1 py-2">{notice.message}</span>
      {onUndo ? (
        <button
          type="button"
          onClick={() => {
            onClose()
            onUndo()
          }}
          className="h-11 px-2 font-semibold underline"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>,
    document.body
  )
}
