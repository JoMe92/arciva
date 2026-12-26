import { useEffect, useRef } from 'react'
import { isDeleteKey, isTyping } from '../../../shared/keyboard'
import { t } from '../../../shared/i18n'

/** Shows the original for as long as it is held. */
export function CompareButton({
  active,
  onChange,
  hasKey = true,
}: {
  active: boolean
  onChange: (active: boolean) => void
  /** With a layer, the key belongs to the brush. */
  hasKey?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={t('Hold to show the original')}
      aria-pressed={active}
      title={hasKey ? t('Hold to show the original (B)') : t('Hold to show the original')}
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
      {active ? <span>{t('Original')}</span> : null}
    </button>
  )
}

/** Shows the photo with and without edits side by side, until it is pressed again. */
export function SplitButton({
  active,
  onChange,
}: {
  active: boolean
  onChange: (active: boolean) => void
}) {
  return (
    <button
      type="button"
      aria-label={t('Before and after side by side')}
      aria-pressed={active}
      title={t('Before and after side by side (Y)')}
      onClick={() => onChange(!active)}
      className={`btn btn--photo absolute right-16 top-3 z-20 w-control px-0 ${active ? 'ring-2 ring-on-photo' : ''}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3v18M8.5 8.5 5 12l3.5 3.5M15.5 8.5 19 12l-3.5 3.5" />
      </svg>
    </button>
  )
}

/** Y shows before and after side by side, H the histogram and J what is too dark or bright.
 *  C and V copy and paste edits, Shift+C compares the selected photos, S starts a slideshow and with Shift opens a stack,
 *  Ctrl+G makes a stack and Ctrl+Shift+G dissolves it, holding B shows the original, Delete removes the photo,
 *  R turns it to the right and with Shift to the left, E exports, I shows the info and Q the edits. */
export function useEditShortcuts(actions: {
  onCopy?: () => void
  onPaste?: () => void
  onPasteChosen?: () => void
  onCompare?: (active: boolean) => void
  onRemove?: () => void
  onTurn?: (quarters: 1 | 3) => void
  onSelectAll?: () => void
  onCompareSelected?: () => void
  onSlideshow?: () => void
  onStack?: () => void
  onUnstack?: () => void
  onToggleStack?: () => void
  onSplit?: () => void
  onHistogram?: () => void
  onClipping?: () => void
  onExport?: () => void
  onInfo?: () => void
  onEdit?: () => void
  /** The photos themselves are shown in a dialog. */
  inDialog?: boolean
}) {
  const latest = useRef(actions)
  useEffect(() => {
    latest.current = actions
  })
  useEffect(() => {
    const stop = () => latest.current.onCompare?.(false)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.repeat) return
      if (isTyping(event.target)) return
      if (!latest.current.inDialog && document.querySelector('[role="dialog"]')) return
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        const { onSelectAll, onStack, onUnstack } = latest.current
        const grouping = event.shiftKey ? onUnstack : onStack
        const action = key === 'a' ? onSelectAll : key === 'g' ? grouping : undefined
        if (!action) return
        event.preventDefault()
        action()
        return
      }
      if (isDeleteKey(event.key)) latest.current.onRemove?.()
      if (key === 'r') latest.current.onTurn?.(event.shiftKey ? 3 : 1)
      if (key === 'c' && event.shiftKey) latest.current.onCompareSelected?.()
      else if (key === 'c') latest.current.onCopy?.()
      if (key === 's' && event.shiftKey) latest.current.onToggleStack?.()
      else if (key === 's') latest.current.onSlideshow?.()
      if (key === 'v' && event.shiftKey) latest.current.onPasteChosen?.()
      else if (key === 'v') latest.current.onPaste?.()
      if (key === 'y') latest.current.onSplit?.()
      if (key === 'h') latest.current.onHistogram?.()
      if (key === 'j') latest.current.onClipping?.()
      if (key === 'e') latest.current.onExport?.()
      if (key === 'i') latest.current.onInfo?.()
      if (key === 'q' && !event.shiftKey) latest.current.onEdit?.()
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
