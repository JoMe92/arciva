import { useLayoutEffect, useRef, useState } from 'react'
import { WorkFailed, WorkMessage } from '../../../components/WorkMessage'
import { besidePlace, shared, type Box } from './besidePlace'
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

/** The place itself, which stays marked until the result is there. */
function Mark({ place, ...frame }: Frame & { place: WorkPlace }) {
  if (place === 'photo') return null
  const { map, width, height } = frame
  if ('point' in place) {
    const [cx, cy] = screenOf(frame, ...place.point)
    return <circle cx={cx} cy={cy} r={POINT} fillOpacity={0.35} fill="white" strokeWidth={2} />
  }
  const { points, radius } = place.stroke
  return (
    <path
      d={strokePath(points, map, width, height)}
      strokeOpacity={0.55}
      strokeWidth={2 * radius * map.longEdge(width)}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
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
  const at = place && besidePlace(size, boxOf(place, frame), hasRoom ? seen : viewer)
  const said = current
    ? current.title
    : outcome === 'done'
      ? t('Done.')
      : outcome === 'cancelled'
        ? t('Cancelled. The photo is as it was.')
        : ''
  return (
    <>
      {/* Always there, as some screen readers only notice a change. */}
      <p role="status" className="sr-only">
        {said}
      </p>
      {works.length || failed?.place ? (
        <svg
          width={frame.width}
          height={frame.height}
          className={`pointer-events-none absolute inset-0 overflow-visible ${works.length ? 'work-place' : ''}`}
          fill="none"
          stroke="white"
          aria-hidden="true"
          data-testid="work-place"
        >
          {works.map((work) => (
            <Mark key={work.id} place={work.place} {...frame} />
          ))}
          {failed?.place ? <Mark place={failed.place} {...frame} /> : null}
        </svg>
      ) : null}
      {at ? (
        <div
          ref={messageRef}
          data-testid="work-message"
          className="absolute z-(--layer-raised) w-max cursor-auto"
          style={{ ...at, maxWidth: viewer.right - viewer.left - 16 }}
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
              onCancel={cancelWork}
            />
          ) : failed ? (
            <WorkFailed
              message={failed.message}
              onRetry={failed.again ?? undefined}
              onClose={forgetFailure}
            />
          ) : null}
        </div>
      ) : null}
    </>
  )
}
