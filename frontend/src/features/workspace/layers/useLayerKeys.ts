import { useEffect, useRef } from 'react'
import { coversPhotos, isTyping } from '../../../shared/keyboard'
import { isTone } from './templates'
import type { LocalEdits } from './useLocalEdits'
import { t } from '../../../shared/i18n'

const SIZE_STEP = 0.05

/**
 * Keys for the mask of the chosen layer: B brush, E eraser, held Alt changes between them,
 * M shows or hides the mask, O changes between lightening and darkening, [ and ] change the size. They come before those of the page, where B
 * shows the photo without edits and E exports.
 */
export function useLayerKeys({
  local,
  active,
  onNotice,
}: {
  local: LocalEdits
  /** The photo and its tools are on the screen. */
  active: boolean
  onNotice: (message: string) => void
}) {
  const latest = useRef({ local, onNotice })
  useEffect(() => {
    latest.current = { local, onNotice }
  })
  const onLayer = active && Boolean(local.layer)
  const painting = active && Boolean(local.paints)

  useEffect(() => {
    if (!onLayer && !painting) return
    const handleKeyDown = (event: KeyboardEvent) => {
      const { local, onNotice } = latest.current
      if (isTyping(event.target) || coversPhotos()) return
      if (event.key === 'Alt' && onLayer && painting) {
        // Some browsers would open their menu.
        event.preventDefault()
        event.stopImmediatePropagation()
        local.setSwapped(true)
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const key = event.key.toLowerCase()
      let done = true
      if (painting && (key === '[' || key === ']')) {
        const size = local.brush.size + (key === ']' ? SIZE_STEP : -SIZE_STEP)
        local.setBrush({ ...local.brush, size: Math.max(0, Math.min(size, 1)) })
      } else if (!onLayer) done = false
      else if (key === 'b' && !event.repeat) local.startMask('brush', false)
      else if (key === 'e' && !event.repeat) local.startMask('brush', true)
      else if (key === 'o' && isTone(local.layer)) {
        if (!event.repeat) local.swapTone()
      } else if (key === 'm' && !event.repeat) {
        const shown = !local.showMask
        local.toggleMask(shown)
        onNotice(shown ? t('The mask is shown.') : t('The mask is hidden.'))
      } else done = ['b', 'e', 'm'].includes(key)
      if (!done) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const back = () => latest.current.local.setSwapped(false)
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Alt') back()
    }
    window.addEventListener('keydown', handleKeyDown, { capture: true })
    window.addEventListener('keyup', handleKeyUp, { capture: true })
    window.addEventListener('blur', back)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true })
      window.removeEventListener('keyup', handleKeyUp, { capture: true })
      window.removeEventListener('blur', back)
      back()
    }
  }, [onLayer, painting])
}
