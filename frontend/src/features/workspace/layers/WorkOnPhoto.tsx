import { useId, useLayoutEffect, useRef, useState, type SVGProps } from 'react'
import { WorkFailed, WorkMessage } from '../../../components/WorkMessage'
import { besidePlace, covers, shared, type Box } from './besidePlace'
import { strokePath } from './brush'
import type { PhotoMap } from './photoMap'
import type { LocalEdits } from './useLocalEdits'
import type { WorkPlace } from './useEditWork'
import { t } from '../../../shared/i18n'

/** Around what was tapped. */
const POINT = 14

type Frame = { map: PhotoMap; width: number; height: number }

const screenOf = ({ map, width, height }: Frame, u: number, v: number) => {
  const [x, y] = map.toFrame(u, v)
  return [x * width, y * height]
}

function boxOf(place: WorkPlace, frame: Frame): Box | null {
  if (place === 'photo') return null
  const points = 'point' in place ? place.point : place.stroke.points
  const radius = 'point' in place ? POINT : place.stroke.radius * frame.map.longEdge(frame.width)
  const xs: number[] = []
  const ys: number[] = []
  for (let at = 0; at < points.length; at += 2) {
    const [x, y] = screenOf(frame, points[at], points[at + 1])
    xs.push(x)
    ys.push(y)
  }
  return {
    left: Math.min(...xs) - radius,
    top: Math.min(...ys) - radius,
    right: Math.max(...xs) + radius,
    bottom: Math.max(...ys) + radius,
  }
}

/**
 * The place itself, which stays marked until the result is there. Its edge is a white line with a
 * dark one around it, so that it is seen on a white sky as well. Only the area inside pulses, and
 * only where something is happening.
 */
function Mark({ place, running, ...frame }: Frame & { place: WorkPlace; running: boolean }) {
  const maskId = useId()
  if (place === 'photo') return null
  const { map, width, height } = frame
  const inside = running ? { className: 'work-place', opacity: 0.55 } : { opacity: 0.15 }
  if ('point' in place) {
    const [cx, cy] = screenOf(frame, ...place.point)
    const circle = { cx, cy, r: POINT }
    return (
      <>
        <circle {...circle} stroke="black" strokeOpacity={0.8} strokeWidth={6} />
        <circle {...circle} strokeWidth={2} />
        <circle {...circle} stroke="none" fill="white" {...inside} />
      </>
    )
  }
  const { points, radius } = place.stroke
  const d = strokePath(points, map, width, height)
  const wide = 2 * radius * map.longEdge(width)
  const area = { x: -wide, y: -wide, width: width + 2 * wide, height: height + 2 * wide }
  const line = (strokeWidth: number, more?: SVGProps<SVGPathElement>) => (
    <path
      d={d}
      strokeWidth={Math.max(1, strokeWidth)}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...more}
    />
  )
  return (
    <>
      <mask id={maskId} maskUnits="userSpaceOnUse" {...area}>
        <rect {...area} fill="white" stroke="none" />
        {line(wide - 4, { stroke: 'black' })}
      </mask>
      <g mask={`url("#${maskId}")`}>
        {line(wide + 4, { stroke: 'black', strokeOpacity: 0.8 })}
        {line(wide)}
      </g>
      {line(wide - 4, inside)}
    </>
  )
}

/**
 * What is worked on at the photo: the places, and beside the first one what happens, or what
 * did not work.
 */
export function WorkOnPhoto({
  local,
  viewer,
  ...frame
}: Frame & {
  local: Pick<LocalEdits, 'works' | 'failure' | 'forgetFailure' | 'outcome' | 'cancelWork'>
  /** The area in which the photo is seen, from the top left of the photo. */
  viewer: Box
}) {
  const { works, failure, forgetFailure, outcome, cancelWork } = local
  const [size, setSize] = useState({ width: 288, height: 64 })
  const messageRef = useRef<HTMLDivElement>(null)
  const [current] = works
  const failed = !current && failure?.place ? failure : null
  const place = current?.place ?? failed?.place
  const isShown = Boolean(place)
  useLayoutEffect(() => {
    const message = messageRef.current
    if (!message) return
    const measure = () => setSize({ width: message.offsetWidth, height: message.offsetHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(message)
    return () => observer.disconnect()
  }, [isShown])

  const photo = { left: 0, top: 0, right: frame.width, bottom: frame.height }
  const seen = shared(photo, viewer)
  // A narrow photo has no room for it.
  const hasRoom =
    seen && seen.right - seen.left >= size.width && seen.bottom - seen.top >= size.height
  const box = place ? boxOf(place, frame) : null
  const onPhoto = place && hasRoom ? besidePlace(size, box, seen) : null
  // The gray around the photo is only used if the message would lie on the place otherwise.
  const at =
    onPhoto && !covers(size, onPhoto, box) ? onPhoto : place && besidePlace(size, box, viewer)
  // More than the height beside the panel can still be scrolled to.
  const height = viewer.bottom - viewer.top - 16
  const isTight = size.height >= height
  /** The button is about to disappear, and the next key would begin at the top of the page. */
  const thenPhoto = (action: () => void) => () => {
    const message = messageRef.current
    if (message?.contains(document.activeElement)) message.parentElement?.focus()
    action()
  }
  const ended =
    outcome === 'done'
      ? t('Done.')
      : outcome === 'cancelled'
        ? t('Cancelled. The photo is as it was.')
        : ''
  return (
    <>
      {/* Always there, as some screen readers only notice a change. */}
      <p role="status" className="sr-only">
        {/* A new element, as the next one can have the same words. */}
        <span key={current?.id ?? 'none'}>{[ended, current?.title].filter(Boolean).join(' ')}</span>
      </p>
      {works.length || failed?.place ? (
        <svg
          width={frame.width}
          height={frame.height}
          className="pointer-events-none absolute inset-0 overflow-visible"
          fill="none"
          stroke="white"
          aria-hidden="true"
          data-testid="work-place"
        >
          {works.map((work) => (
            <Mark key={work.id} place={work.place} running={work === current} {...frame} />
          ))}
          {failed?.place ? <Mark place={failed.place} running={false} {...frame} /> : null}
        </svg>
      ) : null}
      {at ? (
        <div
          ref={messageRef}
          data-testid="work-message"
          className={`absolute z-(--layer-raised) w-max cursor-auto ${isTight ? 'overflow-y-auto' : ''}`}
          style={{ ...at, maxWidth: viewer.right - viewer.left - 16, maxHeight: height }}
          // Neither paints nor moves the photo.
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          {current ? (
            <WorkMessage
              key={current.id}
              title={current.title}
              since={current.since}
              loaded={current.loaded}
              waiting={works.length - 1}
              onCancel={thenPhoto(cancelWork)}
            />
          ) : failed ? (
            <WorkFailed
              message={failed.message}
              onRetry={failed.again ? thenPhoto(failed.again) : undefined}
              onClose={thenPhoto(forgetFailure)}
            />
          ) : null}
        </div>
      ) : null}
    </>
  )
}
