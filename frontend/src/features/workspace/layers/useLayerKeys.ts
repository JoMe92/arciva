import { useEffect, useRef } from 'react'
import { coversPhotos, isTyping } from '../../../shared/keyboard'
import { MASK_VIEWS } from './maskDisplay'
import type { LocalEdits } from './useLocalEdits'

const SIZE_STEP = 0.05

/**
 * Keys for the mask of the chosen layer: B brush, E eraser, held Alt changes between them,
 * M shows the mask, [ and ] change the size. They come before those of the page, where B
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
      else if (key === 'b' && !event.repeat) local.startMask('brush')
      else if (key === 'e' && !event.repeat) local.startMask('eraser')
      else if (key === 'm' && !event.repeat) {
        const at = MASK_VIEWS.findIndex(({ value }) => value === local.display.view)
        const next = MASK_VIEWS[(at + 1) % MASK_VIEWS.length]
        local.setDisplay({ view: next.value })
        onNotice(next.notice)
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
