import type React from 'react'
import { isTyping } from '../shared/keyboard'

export type MenuPlace = {
  x: number
  y: number
  /** Opened with the menu key or Shift + F10. */
  keyboard: boolean
  /** Opened by holding a finger. */
  touch: boolean
}

/** The browser helps with spelling and copying, which a menu of the page cannot. */
const needsBrowser = (event: MouseEvent) => {
  if (event.shiftKey && event.button === 2) return true
  if (isTyping(event.target)) return true
  const chosen = window.getSelection()
  if (!chosen?.rangeCount || chosen.isCollapsed) return false
  // Selected text is there to be copied.
  return Array.from(chosen.getRangeAt(0).getClientRects?.() ?? []).some(
    ({ left, right, top, bottom }) =>
      event.clientX >= left &&
      event.clientX <= right &&
      event.clientY >= top &&
      event.clientY <= bottom
  )
}

/** Where a menu opens, instead of the one of the browser. Null leaves that to the browser. */
export function menuPlace(source: React.MouseEvent | MouseEvent): MenuPlace | null {
  const event = 'nativeEvent' in source ? source.nativeEvent : source
  if (needsBrowser(event)) return null
  source.preventDefault()
  const kind = (event as PointerEvent).pointerType
  const touch = kind ? kind === 'touch' : (window.matchMedia?.('(hover: none)').matches ?? false)
  // Ctrl and a click is a right-click on a Mac.
  const keyboard = event.button !== 2 && !event.ctrlKey && !touch
  let { clientX: x, clientY: y } = event
  if (keyboard && !x && !y && event.target instanceof Element) {
    const box = event.target.getBoundingClientRect()
    x = box.left + Math.min(box.width / 2, 40)
    y = box.top + Math.min(box.height / 2, 40)
  }
  return { x, y, keyboard, touch }
}
