import React from 'react'

export default function PeopleIcon(props: React.SVGProps<SVGSVGElement>) {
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
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M3 19.5c0-3 2.7-5 6-5s6 2 6 5M16 5.3a3.5 3.5 0 0 1 0 6.4M18 15c1.8.8 3 2.4 3 4.5" />
    </svg>
  )
}
