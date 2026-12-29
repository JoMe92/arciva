import { useRef, useState } from 'react'
import { t } from '../shared/i18n'
import type { Shape, ShapeKind } from './api'

export type Placed = {
  key: number | string
  label: string
  shape: Shape
  done?: boolean
  /** After a new crop the start of the line may lie outside the photo. */
  anchor?: [number, number]
}

const MOST_POINTS = 200
/** Smaller than this is a slip of the finger, not an area. */
const LEAST = 0.01

const pathOf = ({ kind, points }: Shape, width: number, height: number): string => {
  const at = points.map(([x, y]) => [x * width, y * height])
  const [[ax, ay], [bx, by] = [0, 0]] = at
  if (kind === 'area') return `M${ax} ${ay}H${bx}V${by}H${ax}Z`
  if (kind === 'line') return `M${at.map(([x, y]) => `${x} ${y}`).join('L')}`
  if (kind === 'point') return ''
  const angle = Math.atan2(by - ay, bx - ax)
  const head = Math.min(Math.hypot(bx - ax, by - ay) * 0.3, Math.max(width, height) * 0.03)
  const wing = (turn: number) =>
    `${bx - head * Math.cos(angle + turn)} ${by - head * Math.sin(angle + turn)}`
  return `M${ax} ${ay}L${bx} ${by}M${wing(0.5)}L${bx} ${by}L${wing(-0.5)}`
}

/** Where the number stands: at the point, or at the beginning of the drawing. */
const anchorOf = ({ kind, points }: Shape): [number, number] =>
  kind === 'area'
    ? [Math.min(points[0][0], points[1][0]), Math.min(points[0][1], points[1][1])]
    : points[0]

/** The marked places on a photo, and a new one while it is drawn. */
export function Shapes({
  placed,
  active,
  onActivate,
  tool,
  onDrawn,
  width,
  height,
  zoom,
}: {
  placed: Placed[]
  active: Placed['key'] | null
  onActivate: (key: Placed['key']) => void
  /** Set while the visitor marks a place. */
  tool: ShapeKind | null
  onDrawn: (shape: Shape) => void
  width: number
  height: number
  zoom: number
}) {
  const [draft, setDraft] = useState<Shape | null>(null)
  const pointer = useRef<number | null>(null)
  const at = (event: React.PointerEvent): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect()
    const part = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 1e4) / 1e4
    return [
      part((event.clientX - box.left) / box.width),
      part((event.clientY - box.top) / box.height),
    ]
  }
  const finish = (shape: Shape | null) => {
    pointer.current = null
    setDraft(null)
    if (!shape) return
    const xs = shape.points.map(([x]) => x)
    const ys = shape.points.map(([, y]) => y)
    const size = Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)
    // A tap with another tool still says which place is meant.
    if (shape.kind !== 'point' && size < LEAST)
      onDrawn({ kind: 'point', points: [shape.points[0]] })
    else onDrawn(shape)
  }
  const draw = {
    onPointerDown: (event: React.PointerEvent) => {
      // The photo must not move meanwhile.
      event.stopPropagation()
      if (!tool || event.button !== 0 || pointer.current !== null) return
      pointer.current = event.pointerId
      event.currentTarget.setPointerCapture?.(event.pointerId)
      const point = at(event)
      setDraft({
        kind: tool,
        points: tool === 'area' || tool === 'arrow' ? [point, point] : [point],
      })
    },
    onPointerMove: (event: React.PointerEvent) => {
      event.stopPropagation()
      if (event.pointerId !== pointer.current) return
      const point = at(event)
      setDraft((now) => {
        if (!now) return now
        if (now.kind === 'point') return { ...now, points: [point] }
        if (now.kind !== 'line') return { ...now, points: [now.points[0], point] }
        const last = now.points[now.points.length - 1]
        if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 0.004) return now
        const points = [...now.points, point]
        // Every second one is enough for a long line.
        return {
          ...now,
          points:
            points.length > MOST_POINTS
              ? points.filter((_, index) => index % 2 === 0 || index === points.length - 1)
              : points,
        }
      })
    },
    onPointerUp: (event: React.PointerEvent) => {
      event.stopPropagation()
      if (event.pointerId === pointer.current) finish(draft)
    },
    onPointerCancel: (event: React.PointerEvent) => {
      event.stopPropagation()
      if (event.pointerId === pointer.current) finish(null)
    },
  }
  const shown: Placed[] = draft ? [...placed, { key: 'draft', label: '', shape: draft }] : placed

  return (
    <div
      data-testid="shapes"
      className={`absolute inset-0 ${tool ? 'cursor-crosshair touch-none' : 'pointer-events-none'}`}
      {...(tool ? draw : {})}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {shown.map(({ key, shape, done }) => {
          const path = pathOf(shape, width, height)
          const strong = key === active || key === 'draft'
          // Two lines, so that it is seen on light and dark photos.
          return (
            <g key={key} opacity={done && !strong ? 0.45 : 1}>
              <path
                d={path}
                stroke="rgb(0 0 0 / 0.55)"
                strokeWidth={(strong ? 6 : 4.5) / zoom}
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={path}
                stroke="#ffffff"
                strokeWidth={(strong ? 3 : 2) / zoom}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )
        })}
      </svg>
      {shown.map(({ key, label, shape, done, anchor }) => {
        const [x, y] = anchor ?? anchorOf(shape)
        const strong = key === active || key === 'draft'
        return (
          <button
            key={key}
            type="button"
            tabIndex={tool ? -1 : 0}
            aria-label={label ? t('Marked place {value}', { value: label }) : t('New place')}
            onPointerDown={(event) => !tool && event.stopPropagation()}
            onClick={() => !tool && onActivate(key)}
            className={`absolute flex h-control w-control items-center justify-center ${tool ? 'pointer-events-none' : 'pointer-events-auto'}`}
            style={{
              left: `${x * 100}%`,
              top: `${y * 100}%`,
              transform: `translate(-50%, -50%) scale(${1 / zoom})`,
            }}
          >
            <span
              className={`flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white px-1 text-caption2 tabular-nums shadow-raised ${
                strong ? 'bg-primary text-primary-contrast' : 'bg-photo-control text-on-photo'
              } ${done && !strong ? 'opacity-60' : ''}`}
            >
              {label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
