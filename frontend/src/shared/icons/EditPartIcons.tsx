import type { SVGProps } from 'react'

const icon = (path: string) =>
  function EditPartIcon(props: SVGProps<SVGSVGElement>) {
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
        <path d={path} />
      </svg>
    )
  }

/** A print that hangs on a line to dry. */
export const DevelopIcon = icon(
  'M2.5 4.5c6 2 13 2 19 0M8 4v4M16 4v4M5.5 8h13v12.5h-13zM5.5 17l4-4 3.5 3.5 2-2 3.5 3'
)
/** The sun. */
export const LightIcon = icon(
  'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4'
)
/** Three colors that are mixed. */
export const ColorIcon = icon(
  'M12 3.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM8 10.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM16 10.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z'
)
export const CropIcon = icon('M6.5 2.5v15h15M2.5 6.5h15v15')
/** Fine lines under a magnifying glass. */
export const DetailIcon = icon(
  'M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM15.5 15.5l5 5M8 8.5v4M10.5 7v7M13 8.5v4'
)
/** A photo, one half of which has a tint. */
export const LooksIcon = icon(
  'M3.5 4.5h17v15h-17zM12 4.5v15M12 9.5l5-5M12 14.5l8.5-8.5M12.5 19l8-8M17 19.5l3.5-3.5'
)
/** A photo with one part of it. */
export const MaskIcon = icon('M3.5 4.5h17v15h-17zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z')
/** A plaster. */
export const RetouchIcon = icon(
  'M4.6 13.4l8.8-8.8a4.2 4.2 0 0 1 6 6l-8.8 8.8a4.2 4.2 0 0 1-6-6ZM8.8 9.2l6 6M10.5 12h.01M13.5 12h.01M12 10.5h.01M12 13.5h.01'
)
