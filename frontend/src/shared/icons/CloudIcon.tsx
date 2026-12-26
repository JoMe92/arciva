import type { SVGProps } from 'react'

/** Only the server has it, and it does not answer. */
export const CloudIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <path d="M7 18.5a4.2 4.2 0 0 1-.5-8.4 5.8 5.8 0 0 1 11.2 1.1 3.7 3.7 0 0 1-.4 7.3z" />
  </svg>
)
