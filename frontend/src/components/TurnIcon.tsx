import React from 'react'

/** An arrow that turns to the right, or to the left. */
export default function TurnIcon({
  left = false,
  ...props
}: React.SVGProps<SVGSVGElement> & { left?: boolean }) {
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
      <g transform={left ? 'matrix(-1 0 0 1 24 0)' : undefined}>
        <path d="M20 4v5h-5" />
        <path d="M19.5 9A8 8 0 1 0 20 13" />
      </g>
    </svg>
  )
}
