import { useEffect, useRef } from 'react'

/** Shows the original for as long as it is held. */
export function CompareButton({
  active,
  onChange,
}: {
  active: boolean
  onChange: (active: boolean) => void
}) {
  return (
    <button
      type="button"
      aria-label="Hold to show the original"
      aria-pressed={active}
      title="Hold to show the original (B)"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture?.(event.pointerId)
        onChange(true)
      }}
      onPointerUp={() => onChange(false)}
      onPointerCancel={() => onChange(false)}
      onLostPointerCapture={() => onChange(false)}
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key === 'Enter') onChange(true)
      }}
      onKeyUp={() => onChange(false)}
      onBlur={() => onChange(false)}
      onContextMenu={(event) => event.preventDefault()}
      className="absolute right-3 top-3 z-20 inline-flex h-11 min-w-11 touch-none select-none items-center justify-center gap-2 rounded-full bg-black/60 px-3 text-[13px] font-semibold text-white [-webkit-touch-callout:none]"
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        <rect x="3.5" y="5" width="17" height="14" rx="2" />
        <path d="M12 3v18" />
        <path d="M12 5h6.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H12z" fill="currentColor" />
      </svg>
      {active ? <span>Original</span> : null}
    </button>
  )
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches('textarea, select, input:not([type="range"], [type="checkbox"])'))

/** C and V copy and paste edits, Shift+C compares the selected photos, holding B shows the original, Delete removes the photo,
 *  R turns it to the right and with Shift to the left. */
export function useEditShortcuts(actions: {
  onCopy?: () => void
  onPaste?: () => void
  onCompare?: (active: boolean) => void
  onRemove?: () => void
  onTurn?: (quarters: 1 | 3) => void
  onSelectAll?: () => void
  onCompareSelected?: () => void
}) {
  const latest = useRef(actions)
  useEffect(() => {
    latest.current = actions
  })
  useEffect(() => {
    const stop = () => latest.current.onCompare?.(false)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.repeat) return
      if (isTyping(event.target) || document.querySelector('[role="dialog"]')) return
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (key !== 'a' || !latest.current.onSelectAll) return
        event.preventDefault()
        latest.current.onSelectAll()
        return
      }
      if (key === 'delete') latest.current.onRemove?.()
      if (key === 'r') latest.current.onTurn?.(event.shiftKey ? 3 : 1)
      if (key === 'c' && event.shiftKey) latest.current.onCompareSelected?.()
      else if (key === 'c') latest.current.onCopy?.()
      if (key === 'v') latest.current.onPaste?.()
      if (key === 'b') latest.current.onCompare?.(true)
    }
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'b') stop()
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', stop)
    }
  }, [])
}
