import { useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import { isUpright, MAX_GUIDES, type Guide } from './guides'
import { Handle, Lines, screenOf, type FrameProps } from './PhotoToolOverlay'
import type { Position } from './types'
import type { LocalEdits } from './useLocalEdits'

/** Shorter ones are taps, and say little about a direction. */
const SHORTEST = 24

type Drawing = { id: number; from: Position; to: Position }

/** Draws lines along edges of the photo, and moves their ends. */
export function GuideLines({ local, ...frame }: FrameProps & { local: LocalEdits }) {
  const { map, width, height } = frame
  const { guides } = local
  const ratio = map.scale[0] / map.scale[1]
  const [drawing, setDrawing] = useState<Drawing | null>(null)
  const drawingRef = useRef<Drawing | null>(null)
  const draw = (next: Drawing | null) => {
    drawingRef.current = next
    setDrawing(next)
  }
  const placeOf = (event: React.PointerEvent<HTMLElement>): Position => {
    const box = event.currentTarget.getBoundingClientRect()
    return [event.clientX - box.left, event.clientY - box.top]
  }
  const inPhoto = ([x, y]: Position): Position =>
    map.toPhoto(x / width, y / height).map((value) => Math.max(0, Math.min(value, 1))) as Position
  const full = guides.length >= MAX_GUIDES
  const shown = guides.map(({ from, to }) => [screenOf(frame, from), screenOf(frame, to)])
  if (drawing) shown.push([drawing.from, drawing.to])

  return (
    <>
      <div
        data-testid="guide-area"
        className={`absolute inset-0 touch-none ${full ? '' : 'cursor-crosshair'}`}
        onPointerDown={(event) => {
          if (event.button !== 0 || full) return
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
          const to = placeOf(event)
          const [across, down] = [to[0] - line.from[0], to[1] - line.from[1]]
          if (Math.hypot(across, down) < SHORTEST) return
          const guide: Guide = {
            from: inPhoto(line.from),
            to: inPhoto(to),
            upright: isUpright(across, down),
          }
          local.setGuides([...guides, guide], ratio)
        }}
        onPointerCancel={() => draw(null)}
      />
      <Lines width={width} height={height}>
        {shown.map(([[x1, y1], [x2, y2]], index) => (
          <line key={index} {...{ x1, y1, x2, y2 }} />
        ))}
      </Lines>
      {guides.flatMap((guide, index) =>
        (['from', 'to'] as const).map((end) => (
          <Handle
            key={`${index} ${end}`}
            at={guide[end]}
            frame={frame}
            label={
              guide.upright
                ? t('End of upright line {value}', { value: index + 1 })
                : t('End of level line {value}', { value: index + 1 })
            }
            small
            size={36}
            onMove={(place, done) => {
              const at = place.map((value) => Math.max(0, Math.min(value, 1))) as Position
              local.setGuides(
                guides.map((entry, other) => (other === index ? { ...entry, [end]: at } : entry)),
                ratio,
                done
              )
            }}
          />
        ))
      )}
    </>
  )
}
