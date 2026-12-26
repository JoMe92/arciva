import React from 'react'

/** Photos as files, which are not in Arciva yet. */
export default function PhotosIcon(props: React.SVGProps<SVGSVGElement>) {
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
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="m4 16.5 4.2-4.2a1.5 1.5 0 0 1 2.1 0l6.7 6.9" />
      <path d="m13.5 15.5 1.6-1.6a1.5 1.5 0 0 1 2.1 0l3 3" />
      <circle cx="15" cy="9" r="1.2" />
    </svg>
  )
}
