import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { trapTab } from '../shared/trapTab'

const MARGIN = 12
const GAP = 10
/** So that the point does not leave the round corner. */
const CORNER = 22
/** Less than this below the button is too little, if there is more above it. */
const ENOUGH = 320

/**
 * More about what a button shows. It opens on request only, hangs below its button, or above it
 * at the bottom of the window, and points at it, so nobody has to ask where it comes from and how to see it again.
 *
 * It has no "×": closing it changes nothing. If it is about work that goes on, say so in it.
 */
export default function Popover({
  label,
  name,
  button: content,
  className = 'btn btn--secondary btn--compact',
  children,
  onOpenChange,
  ...rest
}: {
  /** What the button says to a screen reader, and below the mouse. */
  label: string
  /** The name of what opens. It stays the same while the label counts. */
  name: string
  button: React.ReactNode
  className?: string
  children: (close: () => void) => React.ReactNode
  /** Also told when the button disappears with its page. */
  onOpenChange?: (open: boolean) => void
} & { [data: `data-${string}`]: string | boolean }) {
  const [open, setOpen] = useState(false)
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const close = useCallback(() => {
    setOpen(false)
    button?.focus({ preventScroll: true })
  }, [button])

  const place = useCallback(() => {
    const panel = panelRef.current
    // Closed, there is nothing to place, and measuring makes the browser lay out the page.
    if (!panel || !button) return
    const from = button.getBoundingClientRect()
    const width = panel.offsetWidth
    const left = Math.max(MARGIN, Math.min(from.right - width, window.innerWidth - width - MARGIN))
    const below = window.innerHeight - from.bottom - GAP - MARGIN
    const above = from.top - GAP - MARGIN
    const wanted = panel.firstElementChild?.scrollHeight ?? 0
    const goesUp = below < ENOUGH && wanted > below && above > below
    const point = from.left + from.width / 2 - left
    panel.style.left = `${left}px`
    panel.style.top = goesUp ? 'auto' : `${from.bottom + GAP}px`
    panel.style.bottom = goesUp ? `${window.innerHeight - from.top + GAP}px` : 'auto'
    panel.toggleAttribute('data-above', goesUp)
    panel.style.setProperty(
      '--popover-point',
      `${Math.max(CORNER, Math.min(point, width - CORNER))}px`
    )
    panel.style.setProperty('--popover-room', `${goesUp ? above : below}px`)
  }, [button])

  // The button moves when its numbers get shorter or something appears beside it.
  useLayoutEffect(place)
  useEffect(() => {
    if (!open) return
    panelRef.current?.focus({ preventScroll: true })
    onOpenChange?.(true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('resize', place)
      onOpenChange?.(false)
    }
  }, [open, onOpenChange, place])
  // A button that disappears with its state drops the focus, and with it Escape.
  useEffect(() => {
    if (open && document.activeElement === document.body)
      panelRef.current?.focus({ preventScroll: true })
  })

  return (
    <>
      <button
        ref={setButton}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className={`${className} aria-expanded:border-text aria-expanded:bg-surface-muted`}
        {...rest}
      >
        {content}
      </button>
      {open
        ? createPortal(
            <div className="fixed inset-0 z-(--layer-popover)" onClick={close}>
              <div
                ref={panelRef}
                role="dialog"
                aria-label={name}
                tabIndex={-1}
                className="popover"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  // The page below has shortcuts as well.
                  event.stopPropagation()
                  trapTab(event, panelRef.current)
                  if (event.key === 'Escape') close()
                }}
              >
                <div className="popover__content">{children(close)}</div>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
