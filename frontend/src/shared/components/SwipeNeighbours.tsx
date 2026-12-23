import { SWIPE_GAP } from '../hooks/useSwipeTrack'

export type SwipeNeighbour = {
  id: string
  src: string | null | undefined
  /** Shown until `src` has been loaded. */
  placeholder?: string | null
}

/** The photos that come in from both sides during a swipe. */
export function SwipeNeighbours({
  previous,
  next,
}: {
  previous?: SwipeNeighbour | null
  next?: SwipeNeighbour | null
}) {
  return [previous, next].map((photo, side) =>
    photo?.src ? (
      <img
        key={photo.id}
        src={photo.src}
        alt=""
        aria-hidden="true"
        draggable={false}
        data-testid={side ? 'swipe-next' : 'swipe-previous'}
        className="pointer-events-none absolute inset-y-0 h-full w-full max-w-none select-none bg-contain bg-center bg-no-repeat object-contain"
        style={{
          [side ? 'left' : 'right']: `calc(100% + ${SWIPE_GAP}px)`,
          backgroundImage: photo.placeholder ? `url("${photo.placeholder}")` : undefined,
        }}
      />
    ) : null
  )
}
