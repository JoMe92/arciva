import type { ReactNode, Ref } from 'react'
import { ChevronRightIcon } from '../features/workspace/components/icons'

/** What is needed rarely, closed at first. */
export default function Disclosure({
  title,
  bare = false,
  open,
  onToggle,
  triggerRef,
  children,
}: {
  title: ReactNode
  /** Inside a card or list the surrounding group already has a frame and padding. */
  bare?: boolean
  /** Whether it is open, if it does not begin closed. Goes with `onToggle`. */
  open?: boolean
  /** For what is only loaded once it is open. */
  onToggle?: (open: boolean) => void
  /** Return focus here when an action outside the disclosure disappears. */
  triggerRef?: Ref<HTMLElement>
  children: ReactNode
}) {
  return (
    <details
      className={`group/disclosure${bare ? '' : ' rounded-card border border-border'}`}
      open={open}
      onToggle={onToggle && ((event) => onToggle(event.currentTarget.open))}
    >
      <summary
        ref={triggerRef}
        className={`flex min-h-control cursor-pointer list-none items-center gap-2 rounded-item text-body font-semibold [overflow-wrap:anywhere] hover:bg-surface-hover active:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus${bare ? '' : ' px-3'}`}
      >
        <ChevronRightIcon
          className="h-4 w-4 shrink-0 transition-transform group-open/disclosure:rotate-90"
          aria-hidden="true"
        />
        {title}
      </summary>
      <div className={`space-y-3 text-body${bare ? '' : ' px-3 pb-3'}`}>{children}</div>
    </details>
  )
}
