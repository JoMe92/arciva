import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { focusIfLost } from '../../../shared/focus'
import { t } from '../../../shared/i18n'
import type { PhotoMap } from '../layers/photoMap'
import { Handle, Lines, TOUCH } from '../layers/PhotoToolOverlay'
import type { Position } from '../layers/types'
import type { CropRect } from '../types'
import type { GuideLine } from './geometry'
import type { LineTool } from './useLineTool'

/** Shorter ones are taps, and say little about a direction. In pixels of the screen. */
const SHORTEST = 24
/** A finger that reaches to the edge of the photo still finds the handle. */
const EDGE = 0.012
const ARROW_STEP = 0.002

type Screen = { width: number; height: number }

/** Inside of the photo, and rounded to less than a pixel. */
const within = (value: number) => Math.round(Math.max(0, Math.min(value, 1)) * 1e5) / 1e5

/** The part of a line that can be seen, as straightening moves ends out of the picture. */
export function visiblePart(from: Position, to: Position): [Position, Position] | null {
  let [start, end] = [0, 1]
  for (const axis of [0, 1] as const) {
    const length = to[axis] - from[axis]
    const [low, high] = [EDGE - from[axis], 1 - EDGE - from[axis]]
    if (Math.abs(length) < 1e-9) {
      if (low > 0 || high < 0) return null
      continue
    }
    const [near, far] = [low / length, high / length]
    start = Math.max(start, Math.min(near, far))
    end = Math.min(end, Math.max(near, far))
  }
  if (!(end - start > 1e-6)) return null
  const at = (part: number): Position => [
    from[0] + (to[0] - from[0]) * part,
    from[1] + (to[1] - from[1]) * part,
  ]
  return [at(start), at(end)]
}

/** Straight lines to compare edges with. */
export function PhotoGrid({ width, height }: Screen) {
  const count = width > height ? [12, 8] : [8, 12]
  const inner = (many: number) => Array.from({ length: many - 1 }, (_, at) => (at + 1) / many)
  return (
    <svg
      width={width}
      height={height}
      className="pointer-events-none absolute inset-0"
      stroke="white"
      strokeOpacity={0.45}
      style={{ filter: 'drop-shadow(0 0 1px rgba(0,0,0,0.6))' }}
      data-testid="photo-grid"
      aria-hidden="true"
    >
      {inner(count[0]).map((x) => (
        <line key={`x${x}`} x1={x * width} x2={x * width} y1={0} y2={height} />
      ))}
      {inner(count[1]).map((y) => (
        <line key={`y${y}`} x1={0} x2={width} y1={y * height} y2={y * height} />
      ))}
    </svg>
  )
}

const LENS = 132
const LENS_ZOOM = 2.5

/** What is under the finger, larger and beside it. */
function Magnifier({
  image,
  at: [x, y],
  other,
  width,
  height,
}: Screen & { image: ImageData; at: Position; other: Position }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  /** Pixels of the picture for one of the screen. */
  const density = image.width / width
  const edge = Math.ceil((LENS / LENS_ZOOM) * density) + 2
  const [left, top] = [x * density - edge / 2, y * density - edge / 2]
  const [column, row] = [Math.floor(left), Math.floor(top)]
  useEffect(() => {
    const context = canvasRef.current?.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, edge, edge)
    context.putImageData(image, -column, -row, column, row, edge, edge)
  }, [column, edge, image, row])
  const size = (edge * LENS_ZOOM) / density
  // Above the finger, which would cover it, or below if there is no room.
  const below = y < LENS + 40
  const middle = LENS / 2
  const length = Math.hypot(other[0] - x, other[1] - y) || 1
  const [dx, dy] = [((other[0] - x) / length) * LENS, ((other[1] - y) / length) * LENS]
  return (
    <div
      data-testid="magnifier"
      aria-hidden="true"
      className="pointer-events-none absolute overflow-hidden rounded-full border-2 border-white bg-black shadow-lg"
      style={{
        width: LENS,
        height: LENS,
        left: Math.max(0, Math.min(x - middle, width - LENS)),
        top: below ? Math.min(y + 48, height - LENS) : y - LENS - 36,
      }}
    >
      <canvas
        ref={canvasRef}
        width={edge}
        height={edge}
        className="absolute max-w-none"
        style={{
          width: size,
          height: size,
          left: middle - size / 2 - ((left - column) * LENS_ZOOM) / density,
          top: middle - size / 2 - ((top - row) * LENS_ZOOM) / density,
        }}
      />
      <svg width={LENS} height={LENS} className="absolute left-0 top-0" stroke="white">
        <line x1={middle} y1={middle} x2={middle + dx} y2={middle + dy} strokeWidth="1.5" />
        <circle cx={middle} cy={middle} r="4" fill="none" strokeWidth="1.5" />
      </svg>
    </div>
  )
}

type Drawing = { id: number; from: Position; to: Position }
type Moving = { index: number; end: 'from' | 'to'; place: Position }

/**
 * Draws lines along edges of the photo, and moves their ends. The photo stands still while a line
 * is dragged: if it followed at once, the edge would run away from the finger.
 */
export function LinesOnPhoto({
  tool,
  map,
  width,
  height,
  crop,
  image,
}: Screen & {
  tool: LineTool
  /** Between the whole photo as it is shown and the places of the lines. */
  map: PhotoMap
  /** The part that stays. */
  crop: CropRect
  image: ImageData | null
}) {
  const { lines, mode, full, chosen, choose } = tool
  const frame = { map, width, height }
  const areaRef = useRef<HTMLDivElement>(null)
  // The button that started this is gone, or the line whose end had the keyboard.
  useEffect(() => focusIfLost(areaRef.current), [lines.length])
  const [drawing, setDrawing] = useState<Drawing | null>(null)
  const drawingRef = useRef<Drawing | null>(null)
  const [moving, setMoving] = useState<Moving | null>(null)
  const movingRef = useRef<Moving | null>(null)
  const move = (next: Moving | null) => {
    movingRef.current = next
    setMoving(next)
  }
  const draw = (next: Drawing | null) => {
    drawingRef.current = next
    setDrawing(next)
  }
  const placeOf = (event: React.PointerEvent<HTMLElement>): Position => {
    const box = event.currentTarget.getBoundingClientRect()
    return [event.clientX - box.left, event.clientY - box.top]
  }
  const inPhoto = ([x, y]: Position): Position =>
    map.toPhoto(x / width, y / height).map(within) as Position
  const directionOf = ({ from, to }: Drawing): GuideLine['direction'] => {
    if (mode === 'vertical' || mode === 'horizontal') return mode
    return Math.abs(to[1] - from[1]) >= Math.abs(to[0] - from[0]) ? 'vertical' : 'horizontal'
  }
  /** False if it is only a tap. */
  const keepLine = (line: Drawing) => {
    const long = Math.hypot(line.to[0] - line.from[0], line.to[1] - line.from[1]) >= SHORTEST
    if (long && !full)
      tool.setLines([
        ...lines,
        { from: inPhoto(line.from), to: inPhoto(line.to), direction: directionOf(line) },
      ])
    return long
  }
  const keepEnd = ({ index, end, place }: Moving) =>
    tool.setLines(
      lines.map((line, other) => (other === index ? { ...line, [end]: place } : line)),
      mode,
      index
    )
  const keepHeld = useRef(() => {})
  useLayoutEffect(() => {
    keepHeld.current = () => {
      if (movingRef.current) keepEnd(movingRef.current)
      else if (drawingRef.current) keepLine(drawingRef.current)
    }
  })
  // Another photo takes the lines away, and nobody would hear that they are let go. Here,
  // `setLines` still saves for the photo they were drawn on.
  useLayoutEffect(() => () => keepHeld.current(), [])
  const pixels = ([x, y]: Position): Position => [x * width, y * height]

  const shown = lines.map((line, index) => {
    const now = moving?.index === index ? { ...line, [moving.end]: moving.place } : line
    const [from, to] = [map.toFrame(...now.from), map.toFrame(...now.to)]
    // The end under the finger may be anywhere.
    const part = moving?.index === index ? ([from, to] as const) : visiblePart(from, to)
    return { line, index, part }
  })
  const numberOf = (index: number) =>
    lines.slice(0, index + 1).filter(({ direction }) => direction === lines[index].direction).length

  /** The line at this place. Where two meet, the one that is not chosen yet. */
  const lineAt = ([x, y]: Position) => {
    const near = shown.flatMap(({ part, index }) => {
      if (!part) return []
      const [[x1, y1], [x2, y2]] = part.map(pixels)
      const [dx, dy] = [x2 - x1, y2 - y1]
      const along = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)
      const at = Math.max(0, Math.min(along, 1))
      const distance = Math.hypot(x1 + dx * at - x, y1 + dy * at - y)
      return distance < TOUCH / 2 ? { index, distance: distance + (index === chosen ? 4 : 0) } : []
    })
    return near.sort((a, b) => a.distance - b.distance)[0]?.index ?? null
  }

  const held = moving && shown[moving.index]?.part
  // With four lines, a press only chooses one.
  const sketch = full ? null : drawing
  const lens = sketch
    ? { at: sketch.to, other: sketch.from }
    : held
      ? {
          at: pixels(held[moving.end === 'from' ? 0 : 1]),
          other: pixels(held[moving.end === 'from' ? 1 : 0]),
        }
      : null

  return (
    <div
      ref={areaRef}
      role="group"
      tabIndex={-1}
      aria-label={t('Lines on the photo. Tab goes to their ends, arrow keys move them.')}
      className="absolute inset-0 outline-white focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2"
      data-testid="photo-lines"
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
          style={{
            left: crop.x * width,
            top: crop.y * height,
            width: crop.width * width,
            height: crop.height * height,
          }}
        />
      </div>
      {lens ? <PhotoGrid width={width} height={height} /> : null}
      <div
        data-testid="line-area"
        className={`absolute inset-0 touch-none ${full ? '' : 'cursor-crosshair'}`}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          if (drawingRef.current) {
            // Two fingers zoom.
            if (drawingRef.current.id !== event.pointerId) draw(null)
            return
          }
          if (event.pointerType === 'touch' && !event.isPrimary) return
          event.currentTarget.setPointerCapture?.(event.pointerId)
          const at = placeOf(event)
          draw({ id: event.pointerId, from: at, to: at })
        }}
        onPointerMove={(event) => {
          if (drawingRef.current?.id !== event.pointerId) return
          draw({ ...drawingRef.current, to: placeOf(event) })
        }}
        onPointerUp={(event) => {
          const line = drawingRef.current
          if (line?.id !== event.pointerId) return
          draw(null)
          const done = { ...line, to: placeOf(event) }
          if (!keepLine(done)) choose(lineAt(done.to))
        }}
        onPointerCancel={() => draw(null)}
      />
      <Lines width={width} height={height}>
        {shown.map(({ part, line, index }) => {
          if (!part) return null
          const [[x1, y1], [x2, y2]] = part.map(pixels)
          return (
            <line
              key={index}
              {...{ x1, y1, x2, y2 }}
              strokeWidth={index === chosen ? 3 : 1.5}
              strokeDasharray={line.direction === 'horizontal' ? '10 4' : undefined}
            />
          )
        })}
        {sketch ? (
          <line
            x1={sketch.from[0]}
            y1={sketch.from[1]}
            x2={sketch.to[0]}
            y2={sketch.to[1]}
            strokeWidth="2"
            strokeDasharray={directionOf(sketch) === 'horizontal' ? '10 4' : undefined}
          />
        ) : null}
      </Lines>
      {shown.map(({ part, line, index }) => {
        if (!part || moving) return null
        const upright = line.direction === 'vertical'
        const label = upright
          ? t('Remove upright line {value}', { value: numberOf(index) })
          : t('Remove level line {value}', { value: numberOf(index) })
        return (
          <button
            key={index}
            type="button"
            aria-label={label}
            title={label}
            onClick={() => tool.removeLine(index)}
            className="absolute grid -translate-x-1/2 -translate-y-1/2 touch-none place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            style={{
              left: ((part[0][0] + part[1][0]) / 2) * width,
              top: ((part[0][1] + part[1][1]) / 2) * height,
              width: TOUCH,
              height: TOUCH,
            }}
          >
            <span className="grid h-5 w-5 place-items-center rounded-full bg-black/70 text-sm leading-none text-white">
              ×
            </span>
          </button>
        )
      })}
      {shown.flatMap(({ part, line, index }) =>
        part
          ? (['from', 'to'] as const).map((end, side) => (
              <Handle
                key={`${index} ${end}`}
                at={map.toPhoto(...part[side])}
                frame={frame}
                step={ARROW_STEP}
                active={index === chosen}
                // The next line often begins at the corner where this one ends. With four, there
                // is no next one.
                untouched={index !== chosen && !full}
                onPress={() => choose(index)}
                label={
                  line.direction === 'vertical'
                    ? side
                      ? t('End of upright line {value}', { value: numberOf(index) })
                      : t('Start of upright line {value}', { value: numberOf(index) })
                    : side
                      ? t('End of level line {value}', { value: numberOf(index) })
                      : t('Start of level line {value}', { value: numberOf(index) })
                }
                onRemove={() => tool.removeLine(index)}
                onMove={(to, done) => {
                  const place = to.map(within) as Position
                  choose(index)
                  if (!done) return move({ index, end, place })
                  move(null)
                  keepEnd({ index, end, place })
                }}
              />
            ))
          : []
      )}
      {lens && image ? <Magnifier {...lens} {...{ image, width, height }} /> : null}
    </div>
  )
}
