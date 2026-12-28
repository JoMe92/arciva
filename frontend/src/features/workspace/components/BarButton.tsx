import type { ReactNode } from 'react'

/**
 * A button beside "Done" in the bar at the lower edge of the panel. Where the words do not fit,
 * such as with large text, only its symbol shows. The bar has to be a `@container`.
 * 44 px and not 2.75rem, which would be too wide with the large text.
 */
export function BarButton({
  label,
  icon,
  onClick,
  disabled,
  plain,
}: {
  label: string
  icon: ReactNode
  onClick: () => void
  disabled?: boolean
  plain?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`btn ${plain ? 'btn--plain @min-[16rem]:px-0.5 @min-[18rem]:px-2' : 'btn--secondary @min-[16rem]:px-2 @min-[20rem]:px-4'} min-w-[44px] shrink px-0 @min-[16rem]:min-w-0`}
    >
      <span aria-hidden="true" className="@min-[16rem]:hidden">
        {icon}
      </span>
      <span className="hidden truncate @min-[16rem]:inline">{label}</span>
    </button>
  )
}
