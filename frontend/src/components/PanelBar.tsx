import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** More of the panel would be the bar instead of what it is for. See SCREEN-10 in the rules. */
const LARGEST_SHARE = 1 / 4

const scrollerOf = (element: HTMLElement) => {
  for (let up = element.parentElement; up; up = up.parentElement)
    if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up
  return null
}

function keepAtEdge(bar: HTMLElement, panel: HTMLElement) {
  // What gets the focus must not be behind the bar.
  panel.style.scrollPaddingBottom = `${bar.offsetHeight + 8}px`
  // The list would show below the bar if the panel has a padding.
  bar.style.bottom = `-${getComputedStyle(panel).paddingBottom || '0px'}`
  return () => {
    panel.style.removeProperty('scroll-padding-bottom')
    bar.style.removeProperty('bottom')
  }
}

/**
 * A control below a long list that stays in sight at the lower edge of its panel. In a low panel,
 * and with very large text, it is only at the end of the list, so that the list keeps its place.
 */
export default function PanelBar({
  shown = true,
  onFarAway,
  children,
}: {
  /** Without it, the bar keeps its place at the end and shows nothing, so that nothing moves. */
  shown?: boolean
  /** Whether it is only at the end of the list, so that something else has to lead there. */
  onFarAway?: (farAway: boolean) => void
  children: ReactNode
}) {
  const barRef = useRef<HTMLDivElement | null>(null)
  const [fits, setFits] = useState(false)
  const fixed = shown && fits
  useLayoutEffect(() => {
    const bar = barRef.current
    const panel = bar && scrollerOf(bar)
    if (!panel || typeof ResizeObserver === 'undefined') return
    const measure = () => setFits(bar.offsetHeight <= panel.clientHeight * LARGEST_SHARE)
    const sizes = new ResizeObserver(measure)
    sizes.observe(bar)
    sizes.observe(panel)
    return () => sizes.disconnect()
  }, [])
  useLayoutEffect(() => {
    const bar = barRef.current
    const panel = bar && scrollerOf(bar)
    if (fixed && panel) return keepAtEdge(bar, panel)
  }, [fixed])
  const farAway = shown && !fits
  useLayoutEffect(() => {
    onFarAway?.(farAway)
    return () => onFarAway?.(false)
  }, [farAway, onFarAway])
  return (
    <div
      ref={barRef}
      className={`panel-bar ${fixed ? 'panel-bar--fixed' : ''} ${shown ? '' : 'invisible'}`}
    >
      {children}
    </div>
  )
}
