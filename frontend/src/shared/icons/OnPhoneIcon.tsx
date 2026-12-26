import type { SVGProps } from 'react'

/** Opens without the server. `PhoneIcon` says where a photo came from. */
export const OnPhoneIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <path d="M14 21H8.2A2.2 2.2 0 0 1 6 18.8V5.2A2.2 2.2 0 0 1 8.2 3h5.6A2.2 2.2 0 0 1 16 5.2V9" />
    <path d="m12 14.5 2.8 2.8 5.2-5.3" />
  </svg>
)
