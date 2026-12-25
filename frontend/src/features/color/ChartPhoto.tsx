import { useEffect, useRef, useState } from 'react'
import type { Corners, Place } from '../../shared/api/colorProfiles'
import { gridPlaces, moveCorner } from './chartPlaces'
import { t } from '../../shared/i18n'

const KEYS: Record<string, Place> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}
const CORNER_NAMES = [t('dark skin'), t('bluish green'), t('black'), t('white')]
/** Of the magnifier, which shows what is below the finger. */
const LENS = 112
const LENS_ZOOM = 4

/** The photo with a mark on each patch. The corners can be dragged. */
export function ChartPhoto({
  src,
  corners,
  used,
  onChange,
}: {
  src: string
  corners: Corners | null
  /** False for patches that were left out. */
  used?: boolean[]
  onChange: (corners: Corners) => void
}) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [failed, setFailed] = useState(false)
  const [dragged, setDragged] = useState<number | null>(null)
  const pointerRef = useRef<{ id: number; dx: number; dy: number } | null>(null)

  useEffect(() => {
    const box = boxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width, height })
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  const { width, height } = size
  const at = ([x, y]: Place) => `${x * width},${y * height}`

  const lens = dragged !== null && corners ? corners[dragged] : null
  return (
    <div className="flex items-center justify-center self-start rounded-card bg-photo-backdrop p-2 lg:sticky lg:top-0">
      {failed ? (
        <p className="p-6 text-center text-body text-on-photo">
          {t('The photo could not be loaded.')}
        </p>
      ) : (
        <div ref={boxRef} className="relative max-h-full touch-none select-none">
          <img
            src={src}
            alt={t('Photo with the color chart')}
            draggable={false}
            onError={() => setFailed(true)}
            className="block max-h-[38dvh] max-w-full rounded-tile lg:max-h-[62vh]"
          />
          {corners && width ? (
            <>
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                viewBox={`0 0 ${width} ${height}`}
                aria-hidden="true"
              >
                {[
                  ['var(--photo-control)', 4],
                  ['var(--on-photo)', 1.5],
                ].map(([color, strokeWidth]) => (
                  <polygon
                    key={color}
                    points={corners.map(at).join(' ')}
                    fill="none"
                    stroke={color as string}
                    strokeWidth={strokeWidth}
                  />
                ))}
                {gridPlaces(corners).map(([x, y], patch) => {
                  const left = used && !used[patch]
                  const place = { cx: x * width, cy: y * height, r: left ? 2 : 4 }
                  return (
                    <g key={patch} fill={left ? 'var(--danger)' : 'none'}>
                      {/* Seen on white patches too. */}
                      <circle {...place} stroke="var(--photo-control)" strokeWidth={3.5} />
                      <circle
                        {...place}
                        stroke={left ? 'var(--danger)' : 'var(--on-photo)'}
                        strokeWidth={1.5}
                      />
                    </g>
                  )
                })}
              </svg>
              {corners.map((corner, index) => (
                <button
                  key={index}
                  type="button"
                  aria-label={t('Corner at {value}. Arrow keys move it.', {
                    value: CORNER_NAMES[index],
                  })}
                  className="absolute grid h-control w-control -translate-x-1/2 -translate-y-1/2 cursor-move touch-none place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-focus"
                  style={{ left: corner[0] * width, top: corner[1] * height }}
                  onKeyDown={(event) => {
                    const step = KEYS[event.key]
                    if (!step) return
                    event.preventDefault()
                    event.stopPropagation()
                    const pixels = event.shiftKey ? 10 : 1
                    const to: Place = [
                      corner[0] + (step[0] * pixels) / width,
                      corner[1] + (step[1] * pixels) / height,
                    ]
                    onChange(moveCorner(corners, index, to))
                  }}
                  onPointerDown={(event) => {
                    if (event.button !== 0 || pointerRef.current) return
                    event.currentTarget.setPointerCapture(event.pointerId)
                    // The corner keeps its distance to the finger and does not jump.
                    pointerRef.current = {
                      id: event.pointerId,
                      dx: corner[0] - event.clientX / width,
                      dy: corner[1] - event.clientY / height,
                    }
                    setDragged(index)
                  }}
                  onPointerMove={(event) => {
                    const pointer = pointerRef.current
                    if (pointer?.id !== event.pointerId) return
                    const to: Place = [
                      event.clientX / width + pointer.dx,
                      event.clientY / height + pointer.dy,
                    ]
                    onChange(moveCorner(corners, index, to))
                  }}
                  onLostPointerCapture={() => {
                    pointerRef.current = null
                    setDragged(null)
                  }}
                >
                  <span className="h-4 w-4 rounded-full border-2 border-on-photo bg-photo-control" />
                </button>
              ))}
              {lens ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1 overflow-hidden rounded-full border-2 border-on-photo shadow-raised"
                  style={{
                    width: LENS,
                    height: LENS,
                    // At the side where the finger is not.
                    [lens[0] > 0.5 ? 'left' : 'right']: 4,
                    backgroundImage: `url("${src}")`,
                    backgroundSize: `${width * LENS_ZOOM}px ${height * LENS_ZOOM}px`,
                    backgroundPosition: `${LENS / 2 - lens[0] * width * LENS_ZOOM}px ${
                      LENS / 2 - lens[1] * height * LENS_ZOOM
                    }px`,
                  }}
                >
                  <span className="absolute left-1/2 top-0 h-full border-l border-on-photo" />
                  <span className="absolute left-0 top-1/2 w-full border-t border-on-photo" />
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      )}
    </div>
  )
}
