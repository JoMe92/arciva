import React, { useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import UpDownIcon from '../../../shared/icons/UpDownIcon'

/** The touch area. The pill in it is lower, so that it covers less of the photos. */
const HANDLE_HEIGHT = 44
const VISIBLE_MS = 1500

/** Keys that move the handle, as a share of the way or in screens. */
const KEYS: Record<string, { to?: number; screens?: number }> = {
  Home: { to: 0 },
  End: { to: 1 },
  ArrowUp: { screens: -0.5 },
  ArrowDown: { screens: 0.5 },
  PageUp: { screens: -3 },
  PageDown: { screens: 3 },
}

/**
 * Handle at the edge of a long list that names the date of the photos on the screen
 * and can be dragged to any other date.
 */
export default function TimelineHandle({
  scrollTop,
  scrollHeight,
  clientHeight,
  label,
  valueText,
  edge = 0,
  onScrollTo,
}: {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
  /** As short as the title above the list allows. */
  label: string
  /** The whole date, for a screen reader. */
  valueText: string
  /** Width of the scrollbar, which is dragged as well and must stay free. */
  edge?: number
  onScrollTo: (scrollTop: number) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  /** Where the handle was gripped, measured from its top. */
  const gripRef = useRef(0)
  const [dragging, setDragging] = useState(false)
  const [recent, setRecent] = useState(false)
  const lastTopRef = useRef(scrollTop)

  useEffect(() => {
    if (lastTopRef.current === scrollTop) return
    lastTopRef.current = scrollTop
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the scroll position is the event
    setRecent(true)
    const timer = setTimeout(() => setRecent(false), VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [scrollTop])

  const distance = Math.max(1, scrollHeight - clientHeight)
  const share = Math.min(1, Math.max(0, scrollTop / distance))
  const visible = dragging || recent

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!dragging || !trackRef.current) return
    const track = trackRef.current.getBoundingClientRect()
    const top = event.clientY - track.top - gripRef.current
    const next = top / Math.max(1, track.height - HANDLE_HEIGHT)
    onScrollTo(Math.min(1, Math.max(0, next)) * distance)
  }

  return (
    <div
      ref={trackRef}
      style={{ right: edge }}
      className="pointer-events-none absolute inset-y-0 z-(--layer-raised)"
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label={t('Go to date')}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share * 100)}
        aria-valuetext={valueText}
        onKeyDown={(event) => {
          const move = KEYS[event.key]
          if (!move) return
          event.preventDefault()
          onScrollTo(
            move.to === undefined
              ? scrollTop + (move.screens ?? 0) * clientHeight
              : move.to * distance
          )
        }}
        onPointerDown={(event) => {
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          gripRef.current = event.clientY - event.currentTarget.getBoundingClientRect().top
          setDragging(true)
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        style={{
          height: HANDLE_HEIGHT,
          top: `calc(${share} * (100% - ${HANDLE_HEIGHT}px))`,
        }}
        // The ring is drawn around the pill, as the touch area is larger than what is seen.
        className={`group absolute right-0 flex cursor-grab touch-none select-none items-center pr-2 outline-none transition-opacity duration-(--duration-fast) focus-visible:pointer-events-auto focus-visible:opacity-100 active:cursor-grabbing ${
          visible ? 'pointer-events-auto opacity-100' : 'opacity-0'
        }`}
      >
        <span
          className={`flex h-control-compact items-center gap-1.5 whitespace-nowrap rounded-full border border-border pl-3 pr-2 text-footnote font-semibold tabular-nums text-text shadow-raised transition-colors duration-(--duration-fast) group-hover:bg-surface-hover group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-focus ${
            dragging ? 'bg-surface-hover' : 'bg-surface'
          }`}
        >
          {label}
          <UpDownIcon className="h-4 w-4 text-text-muted" />
        </span>
      </div>
    </div>
  )
}
