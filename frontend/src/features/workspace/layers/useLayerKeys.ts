import { useEffect, useRef } from 'react'
import { coversPhotos, isTyping } from '../../../shared/keyboard'
import { BRUSH_KEYS } from '../../../shared/shortcuts'
import { isTone } from './templates'
import type { LocalEdits } from './useLocalEdits'
import { t } from '../../../shared/i18n'

const [smaller, larger] = BRUSH_KEYS.size
const [harder, softer] = BRUSH_KEYS.softness

function brushStep(value: number, increase: boolean) {
  const next = value + (increase ? 0.05 : -0.05)
  return Math.max(0, Math.min(1, Number(next.toFixed(4))))
}

/**
 * The keys of the mask come before those of the page, where B shows the photo without edits
 * and E exports. Repairs share the size keys, but only the mask brush has keys for its edge.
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
      const altGraph = event.getModifierState('AltGraph') || (event.ctrlKey && event.altKey)
      if (event.key === 'Alt' && !altGraph && onLayer && painting) {
        // Some browsers would open their menu.
        event.preventDefault()
        event.stopImmediatePropagation()
        local.setSwapped(true)
        return
      }
      if (event.metaKey || event.shiftKey) return
      const key = event.key.toLowerCase()
      const resize = painting && (key === smaller || key === larger)
      // Some layouts need AltGr for the brackets. Leave every other modified key alone.
      if ((event.ctrlKey || event.altKey || altGraph) && !(resize && altGraph)) return
      let done = true
      if (resize) {
        local.setBrush({ ...local.brush, size: brushStep(local.brush.size, key === larger) })
      } else if (local.part?.type === 'brush' && (key === harder || key === softer)) {
        local.setBrush({ ...local.brush, softness: brushStep(local.brush.softness, key === softer) })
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
