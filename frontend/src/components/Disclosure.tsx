import type { ReactNode } from 'react'
import { ChevronRightIcon } from '../features/workspace/components/icons'

/** What is needed rarely, closed at first. */
export default function Disclosure({
  title,
  open,
  onToggle,
  children,
}: {
  title: ReactNode
  /** Whether it is open, if it does not begin closed. Goes with `onToggle`. */
  open?: boolean
  /** For what is only loaded once it is open. */
  onToggle?: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <details
      className="group rounded-card border border-border px-3"
      open={open}
      onToggle={onToggle && ((event) => onToggle(event.currentTarget.open))}
    >
      <summary className="flex min-h-control cursor-pointer list-none items-center gap-2 text-body font-semibold">
        <ChevronRightIcon
          className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
        {title}
      </summary>
      <div className="space-y-3 pb-3 text-body">{children}</div>
    </details>
  )
}
