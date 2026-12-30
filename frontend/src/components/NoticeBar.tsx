import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CloseIcon } from '../features/workspace/components/icons'
import WarningIcon from '../shared/icons/WarningIcon'
import { t } from '../shared/i18n'
import { trapTab } from '../shared/trapTab'

const VISIBLE_MS = 6000
/** Long enough to read it, decide and reach the button. */
const WITH_ACTION_MS = 12000

export type Notice = {
  message: string
  /** Something did not work. Stays until it is closed. */
  failed?: boolean
}

/**
 * How far from the bottom the notice has to be, so that it covers nothing with
 * `data-keep-clear` and no photo of the filmstrip. Null if nothing is in its way.
 */
function useRoomBelow(ref: React.RefObject<HTMLElement | null>) {
  const [room, setRoom] = useState<number | null>(null)
  useLayoutEffect(() => {
    const measure = () => {
      const own = ref.current?.getBoundingClientRect()
      if (!own) return
      const tops = [...document.querySelectorAll('[data-keep-clear], .thumb-strip')]
        .map((control) => control.getBoundingClientRect())
        .filter(({ height, left, right }) => height && left < own.right && right > own.left)
        .map(({ top }) => top)
      setRoom(tops.length ? Math.round(window.innerHeight - Math.min(...tops)) : null)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
    // Every time: another photo or view may have other controls.
  })
  return room
}

/** A short message above the page that offers to undo what just happened. */
export default function NoticeBar({
  notice,
  onUndo,
  actionLabel = t('Undo'),
  second,
  panel,
  onClose,
}: {
  /** The time starts again with every new object. */
  notice: Notice
  onUndo?: () => void
  /** For another action than undo. */
  actionLabel?: string
  /** Something else to do now, such as opening what was made. */
  second?: { label: string; onSelect: () => void }
  /** Keep actions in reach of the keyboard and screen readers inside an open dialog. */
  panel?: HTMLElement | null
  onClose: () => void
}) {
  // Nobody is in time while reading or on the way to the button.
  const [held, setHeld] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const room = useRoomBelow(ref)
  const bottom = !panel && room ? `max(var(--notice-bottom), calc(${room}px + 0.5rem))` : undefined
  const place = panel
    ? 'm-2 max-h-[40dvh] shrink-0 flex-wrap overflow-y-auto'
    : 'beside-agent fixed inset-x-4 bottom-(--notice-bottom) [--notice-bottom:7.5rem] short:[--notice-bottom:4rem] z-(--layer-notice) mx-auto max-w-md lg:[--notice-bottom:2rem]'
  const dismiss = () => {
    if (ref.current?.contains(document.activeElement)) panel?.focus({ preventScroll: true })
    onClose()
  }
  const withAction = Boolean(onUndo || second)
  // Keep the explanation readable when a failure offers both undo and retry.
  const stacked = notice.failed && Boolean(second)
  useEffect(() => {
    if (held || notice.failed) return
    const timer = setTimeout(onClose, withAction ? WITH_ACTION_MS : VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [held, notice, onClose, withAction])

  return createPortal(
    <div
      ref={ref}
      style={{
        bottom,
        maxHeight: !panel && stacked
          ? `calc(100dvh - ${bottom ?? 'var(--notice-bottom)'} - 0.5rem)`
          : undefined,
      }}
      onKeyDown={(event) => {
        if (!panel) return
        // A portal is inside the panel in the DOM but outside its React keyboard handler.
        trapTab(event, panel)
        if (event.key === 'Escape') {
          event.stopPropagation()
          dismiss()
        }
      }}
      role={notice.failed ? 'alert' : 'status'}
      onPointerEnter={(event) => event.pointerType === 'mouse' && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={`${place} flex items-center gap-1 rounded-card bg-text py-1 pl-4 pr-1 text-sm text-surface shadow-xl ${stacked ? 'flex-wrap overflow-y-auto [&>.icon-button]:ml-auto' : ''}`}
    >
      <div
        className={stacked ? 'flex w-full items-center gap-1 [overflow-wrap:anywhere]' : 'contents'}
      >
        {notice.failed ? <WarningIcon className="mr-2 h-5 w-5 flex-none" /> : null}
      <span className={`flex-1 wrap-anywhere py-2 ${panel ? 'basis-44' : ''}`}>
        {notice.message}
      </span>
      </div>
      {onUndo ? (
        <button
          type="button"
          onClick={() => {
            dismiss()
            onUndo()
          }}
          className="h-11 px-3 font-semibold underline"
        >
          {actionLabel}
        </button>
      ) : null}
      {second ? (
        <button
          type="button"
          onClick={() => {
            dismiss()
            second.onSelect()
          }}
          className="h-11 px-3 font-semibold underline"
        >
          {second.label}
        </button>
      ) : null}
      <button
        type="button"
        aria-label={t('Close message')}
        title={t('Close message')}
        onClick={dismiss}
        className="icon-button icon-button--plain"
      >
        <CloseIcon className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>,
    panel ?? document.body
  )
}
