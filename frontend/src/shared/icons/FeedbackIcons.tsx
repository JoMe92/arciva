import type { ReactNode, SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const line = (path: ReactNode) =>
  function Icon(props: IconProps) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        {path}
      </svg>
    )
  }

export const CommentIcon = line(
  <path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5Z" />
)
export const DownloadIcon = line(<path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14" />)
export const PointIcon = line(
  <>
    <circle cx="12" cy="12" r="7.5" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
  </>
)
export const AreaIcon = line(<rect x="4.5" y="6" width="15" height="12" rx="1.5" />)
export const ArrowIcon = line(<path d="M5 19 18.5 5.5M10 5h9v9" />)
export const DrawIcon = line(<path d="M4 16c2-7 5-10 7-9s-2 8 0 9 4-5 6-5 1 4 3 4" />)

/** Filled only when it is set. */
export function StarIcon({ filled, ...props }: IconProps & { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="m12 4 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8L12 4Z" />
    </svg>
  )
}
