import React from 'react'

/** What can be dragged up and down. Drawn for 16 px, beside a text. */
export default function UpDownIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="m5 6.5 3-3 3 3M5 9.5l3 3 3-3" />
    </svg>
  )
}
