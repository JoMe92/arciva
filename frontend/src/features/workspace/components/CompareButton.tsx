import { useEffect, useRef } from 'react'
import { coversPhotos, isDeleteKey, isTyping } from '../../../shared/keyboard'
import { holdHandlers } from '../../../shared/hold'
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
      {...holdHandlers(onChange)}
      className={`${active ? 'btn btn--photo' : 'icon-button icon-button--photo'} absolute right-3 top-3 z-20 touch-none select-none [-webkit-touch-callout:none]`}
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
      className={`icon-button icon-button--photo absolute right-16 top-3 z-20 ${active ? 'ring-2 ring-on-photo' : ''}`}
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

type EditShortcuts = {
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
}

function actionFor(event: KeyboardEvent, actions: EditShortcuts) {
  const key = event.key.toLowerCase()
  if (event.ctrlKey || event.metaKey) {
    if (key === 'a') return actions.onSelectAll
    if (key === 'g') return event.shiftKey ? actions.onUnstack : actions.onStack
    return
  }
  if (isDeleteKey(event.key)) {
    if (event.target instanceof Element && event.target.closest('input, [role="slider"]')) return
    return actions.onRemove
  }
  if (key === 'r' && actions.onTurn) return () => actions.onTurn?.(event.shiftKey ? 3 : 1)
  if (key === 'c') return event.shiftKey ? actions.onCompareSelected : actions.onCopy
  if (key === 's') return event.shiftKey ? actions.onToggleStack : actions.onSlideshow
  if (key === 'v') return event.shiftKey ? actions.onPasteChosen : actions.onPaste
  if (key === 'y') return actions.onSplit
  if (key === 'h') return actions.onHistogram
  if (key === 'j') return actions.onClipping
  if (key === 'e') return actions.onExport
  if (key === 'i') return actions.onInfo
  if (key === 'q' && !event.shiftKey) return actions.onEdit
  if (key === 'b' && actions.onCompare) return () => actions.onCompare?.(true)
}

/** Y shows before and after side by side, H the histogram and J what is too dark or bright.
 *  C and V copy and paste edits, Shift+C compares the selected photos, S starts a slideshow and with Shift opens a stack,
 *  Ctrl+G makes a stack and Ctrl+Shift+G dissolves it, holding B shows the original, Delete removes the photo,
 *  R turns it to the right and with Shift to the left, E exports, I shows the info and Q the edits. */
export function useEditShortcuts(actions: EditShortcuts) {
  const latest = useRef(actions)
  useEffect(() => {
    latest.current = actions
  })
  useEffect(() => {
    const stop = () => latest.current.onCompare?.(false)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.repeat) return
      if (event.defaultPrevented) return
      // Arrow keys belong to the viewer. Only a matching shortcut needs to search the page.
      const action = actionFor(event, latest.current)
      if (!action || isTyping(event.target) || coversPhotos(latest.current.inDialog)) return
      if (event.ctrlKey || event.metaKey) event.preventDefault()
      action()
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
