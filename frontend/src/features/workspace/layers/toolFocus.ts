import { useEffect, useRef, type RefObject } from 'react'
import type { MaskType } from './types'

/** What was pressed last. The focus only follows those who work with the keyboard. */
let lastKey: string | null = null
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', ({ key }) => (lastKey = key), { capture: true })
  window.addEventListener('pointerdown', () => (lastKey = null), { capture: true })
}

/** The button of a tool in the panel. */
const buttonOf = (tool: MaskType) =>
  document.querySelector<HTMLElement>(`[data-mask-tool="${tool}"]`)

/**
 * A tool that was chosen with the keyboard goes on at the photo, so the focus goes there. When the
 * tool ends, it goes back to its button, or to where it came from.
 */
export function useToolFocus(
  ref: RefObject<HTMLElement | null>,
  /** Undefined for what does not begin the work, such as the second handle. */
  tool: MaskType | 'other' | undefined
) {
  const latest = useRef(tool)
  useEffect(() => {
    latest.current = tool
  })
  const starts = tool !== undefined
  useEffect(() => {
    const target = ref.current
    if (!starts || !target || (lastKey !== 'Enter' && lastKey !== ' ')) return
    const before = document.activeElement as HTMLElement | null
    target.focus({ preventScroll: true })
    return () => {
      // Whoever has gone on already keeps the focus.
      if (lastKey === null || document.activeElement !== document.body) return
      const type = latest.current
      const button = type && type !== 'other' ? buttonOf(type) : null
      ;(button ?? before)?.focus({ preventScroll: true })
    }
  }, [ref, starts])
}
