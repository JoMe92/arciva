import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { CurvePoint } from '../quickFixState'
import { tonePath, type PhotoTones } from '../photoTones'
import { NEAR, type PickedTone } from '../layers/pickTone'
import { isDeleteKey } from '../../../shared/keyboard'
import { ValueField, type SliderEvents } from './QuickFixSlider'
import { createMonotoneSpline, getSplinePath } from './SplineUtils'
import { t } from '../../../shared/i18n'

const BOX = 256
/** How far from a point or the line a mouse and a finger still hit it, in px. */
const REACH = { mouse: 12, finger: 24 }
/** Two points at the same place would make the curve jump. */
const GAP = 0.01
const ARROWS: Record<string, [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowDown: [0, -1],
  ArrowUp: [0, 1],
}

const inside = (value: number) => Math.max(0, Math.min(value, 1))
const tone = (value: number) => String(Math.round(255 * value))

/** The first and the last point stay at their side, the others between their neighbours. */
function movedPoint(points: CurvePoint[], index: number, { x, y }: CurvePoint): CurvePoint[] {
  const [before, after] = [points[index - 1], points[index + 1]]
  const place =
    before && after ? Math.max(before.x + GAP, Math.min(inside(x), after.x - GAP)) : points[index].x
  return points.map((point, at) => (at === index ? { x: place, y: inside(y) } : point))
}

/** A curve from dark (left) to bright (right), with points that bend it. */
export function CurveEditor({
  points: unsorted,
  onChange,
  color,
  tones = [],
  disabled = false,
  sliderEvents = {},
  picked = null,
}: {
  points: CurvePoint[]
  onChange: (points: CurvePoint[]) => void
  color: string
  /** How often each brightness occurs, behind the curve. */
  tones?: { values: PhotoTones['red']; highest: number }[]
  disabled?: boolean
  sliderEvents?: SliderEvents
  /** The tone that was taken from the photo last. Its point is chosen as soon as it is there. */
  picked?: PickedTone | null
}) {
  const [chosen, setChosen] = useState<number | null>(null)
  const [seen, setSeen] = useState(picked)
  /** From the pointer to the point it holds, so that the point does not jump. */
  const held = useRef<{ x: number; y: number } | null>(null)
  const field = useRef<SVGSVGElement | null>(null)
  useEffect(() => {
    // A finger moves the point it holds, and scrolls the tools beside the line. Not
    // `onTouchMove`, which cannot keep the browser from scrolling.
    const element = field.current
    const keep = (event: TouchEvent) => {
      if (held.current) event.preventDefault()
    }
    element?.addEventListener('touchmove', keep, { passive: false })
    return () => element?.removeEventListener('touchmove', keep)
  }, [])
  const points = useMemo(() => [...unsorted].sort((a, b) => a.x - b.x), [unsorted])
  if (picked && picked !== seen) {
    const index = points.findIndex(({ x }) => Math.abs(x - picked.tone) < NEAR)
    if (index >= 0) {
      setSeen(picked)
      setChosen(index)
    }
  }
  const editor = useRef<HTMLDivElement | null>(null)
  const first = useRef(seen)
  useEffect(() => {
    // On a phone, the button for the photo is below the curve.
    if (seen !== first.current) editor.current?.scrollIntoView?.({ block: 'nearest' })
  }, [seen])
  const point = chosen === null ? undefined : points[chosen]
  const isEnd = chosen === 0 || chosen === points.length - 1

  const placeOf = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    return {
      x: (event.clientX - box.left) / box.width,
      y: 1 - (event.clientY - box.top) / box.height,
      width: box.width,
      height: box.height,
    }
  }

  const take = (event: PointerEvent<SVGSVGElement>) => {
    if (disabled || event.button !== 0) return
    // A number that is being entered counts now, before another point is chosen.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const { x, y, width, height } = placeOf(event)
    const reach = event.pointerType === 'touch' ? REACH.finger : REACH.mouse
    const distances = points.map((entry) =>
      Math.hypot((entry.x - x) * width, (entry.y - y) * height)
    )
    const nearest = distances.indexOf(Math.min(...distances))
    if (distances[nearest] <= reach) {
      held.current = { x: points[nearest].x - x, y: points[nearest].y - y }
      setChosen(nearest)
      sliderEvents.onPointerDown?.(event)
      return
    }
    const line = createMonotoneSpline(points)(x)
    const index = points.findIndex((entry) => entry.x > x)
    const room = index > 0 && x - points[index - 1].x > GAP && points[index].x - x > GAP
    if (!room || Math.abs(line - y) * height > reach) {
      // A finger may only scroll to the numbers of the chosen point.
      if (event.pointerType !== 'touch') setChosen(null)
      return
    }
    // On the line, so that the photo does not change before the point is moved.
    held.current = { x: 0, y: line - y }
    setChosen(index)
    sliderEvents.onPointerDown?.(event)
    onChange([...points.slice(0, index), { x, y: line }, ...points.slice(index)])
  }

  const move = (event: PointerEvent<SVGSVGElement>) => {
    if (!held.current || chosen === null || !points[chosen]) return
    const { x, y } = placeOf(event)
    onChange(movedPoint(points, chosen, { x: x + held.current.x, y: y + held.current.y }))
  }

  const remove = (index: number) => {
    if (disabled || index === 0 || index === points.length - 1) return
    setChosen(null)
    onChange(points.filter((_, at) => at !== index))
  }

  const pressKey = (event: KeyboardEvent, index: number) => {
    const arrow = ARROWS[event.key]
    if (!arrow && !isDeleteKey(event.key)) return
    event.preventDefault()
    // The same keys move between the photos and remove them.
    event.stopPropagation()
    if (!arrow) return remove(index)
    const step = (event.shiftKey ? 10 : 1) / 255
    const { x, y } = points[index]
    onChange(movedPoint(points, index, { x: x + arrow[0] * step, y: y + arrow[1] * step }))
  }

  return (
    <div ref={editor}>
      <div className="relative aspect-square w-full select-none rounded-field bg-surface-muted p-2">
        <svg
          ref={field}
          viewBox={`0 0 ${BOX} ${BOX}`}
          role="group"
          aria-label={t('Curve')}
          className="h-full w-full touch-pan-y overflow-visible"
          onPointerDown={take}
          onPointerMove={move}
          onPointerUp={(event) => {
            held.current = null
            sliderEvents.onPointerUp?.(event)
          }}
          onPointerCancel={(event) => {
            held.current = null
            sliderEvents.onPointerCancel?.(event)
          }}
          // Afterwards, the arrow keys belong to the photos, as after a slider.
          onMouseDown={(event) => event.preventDefault()}
        >
          {tones.map(({ values, highest }, index) => (
            <path
              key={index}
              d={tonePath(values, highest)}
              transform={`scale(1 ${BOX / 100})`}
              fill={color}
              fillOpacity={0.3 / tones.length}
            />
          ))}
          <path
            d={`M64 0V${BOX}M128 0V${BOX}M192 0V${BOX}M0 64H${BOX}M0 128H${BOX}M0 192H${BOX}`}
            stroke="var(--border)"
            fill="none"
          />
          <path d={`M0 ${BOX}L${BOX} 0`} stroke="var(--border)" strokeDasharray="4 4" fill="none" />
          <rect
            width={BOX}
            height={BOX}
            fill="none"
            stroke="var(--text-muted)"
            strokeOpacity="0.2"
          />
          <path
            d={getSplinePath(points, BOX, BOX)}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {points.map(({ x, y }, index) => (
            <g
              // Points have no name, and their order does not change.
              key={index}
              role="button"
              tabIndex={disabled ? -1 : 0}
              aria-pressed={index === chosen}
              aria-label={t('Point {number}: {input} becomes {output}', {
                number: index + 1,
                input: tone(x),
                output: tone(y),
              })}
              transform={`translate(${x * BOX}, ${(1 - y) * BOX})`}
              onFocus={() => setChosen(index)}
              onKeyDown={(event) => pressKey(event, index)}
              onDoubleClick={() => remove(index)}
              className="cursor-pointer outline-none [&:focus-visible>circle]:stroke-[4]"
            >
              <circle
                r={index === chosen ? 7 : 5.5}
                fill={index === chosen ? color : 'var(--surface)'}
                stroke={index === chosen ? 'var(--surface)' : color}
                strokeWidth="1.5"
              />
            </g>
          ))}
        </svg>
      </div>
      <div className="flex min-h-10 items-center gap-2 text-caption pointer-coarse:min-h-11">
        {point && chosen !== null ? (
          <>
            {isEnd ? (
              <span className="tabular-nums text-text-muted">
                {t('Input')} {tone(point.x)}
              </span>
            ) : (
              <span className="flex h-8 items-center gap-2">
                {t('Input')}
                <ValueField
                  key={chosen}
                  label={t('Input')}
                  text={tone(point.x)}
                  signed={false}
                  changed={false}
                  disabled={disabled}
                  onEnter={(value) =>
                    onChange(movedPoint(points, chosen, { x: value / 255, y: point.y }))
                  }
                />
              </span>
            )}
            <span className="flex h-8 items-center gap-2">
              {t('Output')}
              <ValueField
                key={chosen}
                label={t('Output')}
                text={tone(point.y)}
                signed={false}
                changed={false}
                disabled={disabled}
                onEnter={(value) =>
                  onChange(movedPoint(points, chosen, { x: point.x, y: value / 255 }))
                }
              />
            </span>
            {isEnd ? null : (
              <button
                type="button"
                disabled={disabled}
                onClick={() => remove(chosen)}
                className="btn btn--plain btn--compact ml-auto"
              >
                {t('Delete point')}
              </button>
            )}
          </>
        ) : (
          <span className="text-text-muted">{t('Press on the line to add a point.')}</span>
        )}
      </div>
    </div>
  )
}
