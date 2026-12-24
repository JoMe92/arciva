import type { SVGProps } from 'react'

/** A strip of film with its holes. */
export default function FilmIcon(props: SVGProps<SVGSVGElement>) {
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
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M3.5 8.5h17M3.5 15.5h17M7.5 4.5v4M12 4.5v4M16.5 4.5v4M7.5 15.5v4M12 15.5v4M16.5 15.5v4" />
    </svg>
  )
}
