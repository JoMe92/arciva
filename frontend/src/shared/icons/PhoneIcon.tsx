import type { SVGProps } from 'react'

export const PhoneIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <rect x="7" y="3" width="10" height="18" rx="2.2" />
    <path d="M10.8 17.8h2.4" />
  </svg>
)
