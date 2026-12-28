import React from 'react'

const lines = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: '1.6',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

/** Shows one of several things larger. */
export function EnlargeIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg {...lines} {...props}>
      <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />
    </svg>
  )
}

/** Back from the large one to all four. */
export function AllFourIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg {...lines} {...props}>
      <circle cx="7.5" cy="7.5" r="3.5" />
      <circle cx="16.5" cy="7.5" r="3.5" />
      <circle cx="7.5" cy="16.5" r="3.5" />
      <circle cx="16.5" cy="16.5" r="3.5" />
    </svg>
  )
}
