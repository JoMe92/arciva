import type { SVGProps } from 'react'

/** Takes a value from the photo. */
export default function DropperIcon(props: SVGProps<SVGSVGElement>) {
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
      <path d="m13 7 4 4M4 20l1-4 9.5-9.5 3 3L8 19l-4 1ZM14.5 6.5l1.7-1.7a2.12 2.12 0 0 1 3 3L17.5 9.5" />
    </svg>
  )
}
