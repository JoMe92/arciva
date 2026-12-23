import React from 'react'

export default function LibraryIcon(props: React.SVGProps<SVGSVGElement>) {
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
      <rect x="3.5" y="6.5" width="14" height="13" rx="2" />
      <path d="M7 3.5h11.5a2 2 0 0 1 2 2V16" />
      <path d="m4 16.5 3.8-3.8a1.5 1.5 0 0 1 2.1 0l5.6 5.8" />
      <circle cx="13" cy="10.5" r="1" />
    </svg>
  )
}
