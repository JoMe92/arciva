import React from 'react'

/** Two halves beside the line that mirrors them, or above and below it. */
export default function MirrorIcon({
  upsideDown = false,
  ...props
}: React.SVGProps<SVGSVGElement> & { upsideDown?: boolean }) {
  return (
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
      <g transform={upsideDown ? 'rotate(90 12 12)' : undefined}>
        <path d="M12 3v18" strokeDasharray="2.5 2.5" />
        <path d="M8.5 7v10H3z" />
        <path d="M15.5 7v10H21z" />
      </g>
    </svg>
  )
}
