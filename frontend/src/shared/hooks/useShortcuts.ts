import { useEffect, useRef } from 'react'
import { coversPhotos, isTyping } from '../keyboard'

/**
 * Shortcuts without Ctrl or Alt, by their lower case key, such as `n`, `?` or `shift+l`.
 * They do nothing while the user writes, or while a dialog or a menu is open.
 */
export function useShortcuts(shortcuts: Record<string, (() => void) | undefined>) {
  const latest = useRef(shortcuts)
  useEffect(() => {
    latest.current = shortcuts
  })
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      if (event.defaultPrevented) return
      const key = event.key.toLowerCase()
      // Signs such as "?" need Shift on some keyboards and not on others.
      const letter = /^[a-z]$/.test(key)
      const action = latest.current[letter && event.shiftKey ? `shift+${key}` : key]
      if (!action || isTyping(event.target) || coversPhotos()) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
