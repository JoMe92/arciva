import type { SVGProps } from 'react'
import type { LayerStart } from '../layers/layerState'
import type { MaskType } from '../layers/types'

export function LineIcon({ path, className = 'h-5 w-5' }: { path: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}

export const PATHS = {
  plus: 'M12 5v14M5 12h14',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  layer: 'M12 4 3 9l9 5 9-5-9-5ZM3 14l9 5 9-5',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
} as const

export const MASK_PATHS: Record<MaskType, string> = {
  brush: 'M20 4 9.5 14.5M9 14a3.5 3.5 0 0 0-4 3.5c0 1.5-1 2-2 2.5 3 1 8 .5 8-3.5 0-1-.8-2.2-2-2.5Z',
  linear: 'M4 4h16v16H4zM4 9h16M4 13h16M4 16h16',
  radial: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7ZM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
  luma: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  color: 'M12 3s7 7 7 11.5a7 7 0 0 1-14 0C5 10 12 3 12 3ZM8.5 15a3.5 3.5 0 0 0 3.5 3.5',
  image:
    'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
}

export const START_PATHS: Record<LayerStart, string> = {
  ...MASK_PATHS,
  object: MASK_PATHS.image,
  /** All around a person. */
  background:
    'M4 4h16v16H4zM8.5 20c0-3 1.5-5 3.5-5s3.5 2 3.5 5M12 8a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM4 9l4-5M4 14l3-3.5M17 4l-1 1.5M20 7l-3 4M20 13l-3 3.5',
  whole: 'M4 5h16v14H4zM4 16l4.5-5 4 4.5 2.5-2.5 5 5M15.5 8.5h.01',
}

/** For the bar with the parts of the edits. */
const partIcon = (path: string) => (props: SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <path d={path} />
  </svg>
)

export const LayersIcon = partIcon(PATHS.layer)
/** A part of the photo that is chosen, inside its frame. */
export const MaskIcon = partIcon('M4 5h16v14H4zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z')
