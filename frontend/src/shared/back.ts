import { useEffect, useRef } from 'react'

/**
 * The button and the gesture "back" of an Android phone, which `MainActivity.kt` reports. They
 * first close what lies above the page, then end what the page is busy with, such as a selection.
 * Only after that, the app goes to the page before.
 */

const LAYERS = '[role="dialog"], [role="menu"]'

/** What the page is busy with. The last one ends first. */
const steps: (() => void)[] = []

/** While `active`, "back" calls `leave` instead of leaving the page. */
export function useBack(active: boolean, leave: () => void) {
  const latest = useRef(leave)
  useEffect(() => {
    latest.current = leave
  })
  useEffect(() => {
    if (!active) return
    const step = () => latest.current()
    steps.push(step)
    return () => {
      steps.splice(steps.indexOf(step), 1)
    }
  }, [active])
}

/** The dialog or the menu that nothing else covers. Of two beside each other, the used one. */
function topLayer(): Element | undefined {
  const layers = [...document.querySelectorAll(LAYERS)].reverse()
  const isOnTop = (layer: Element) => {
    const { left, top, width, height } = layer.getBoundingClientRect()
    return layer.contains(document.elementFromPoint(left + width / 2, top + height / 2))
  }
  const used = layers.find((layer) => layer.contains(document.activeElement))
  return (used && isOnTop(used) ? used : layers.find(isOnTop)) ?? layers[0]
}

/** Returns whether there was something to close or to end. */
export function goBackOnPage(): boolean {
  const layer = topLayer()
  if (layer) {
    // They all close with this key, unless they are busy.
    layer.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    )
    return true
  }
  const step = steps.at(-1)
  step?.()
  return step !== undefined
}

/** The app goes back itself, unless the page has taken the event. */
export function listenForBack() {
  window.addEventListener('arciva:back', (event) => {
    if (goBackOnPage()) event.preventDefault()
  })
}
