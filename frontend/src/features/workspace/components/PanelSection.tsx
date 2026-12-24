import type { ReactNode, Ref } from 'react'
import { ChevronRightIcon } from './icons'

/** A part of a side panel that can be closed, separated from the next one by a line. */
export function PanelSection({
  id,
  ref,
  icon,
  label,
  open,
  onToggle,
  children,
}: {
  id: string
  ref?: Ref<HTMLElement>
  icon: ReactNode
  label: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section
      id={id}
      ref={ref}
      tabIndex={-1}
      className="flex shrink-0 flex-col border-b border-[var(--border,#EDE1C6)] outline-none last:border-b-0"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-content`}
        onClick={onToggle}
        className="flex min-h-11 items-center gap-2 px-4 text-left text-sm font-semibold text-[var(--text,#1F1E1B)] hover:bg-[var(--surface-subtle,#FBF7EF)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring,#1A73E8)]"
      >
        <span className="text-[var(--text-muted,#6B645B)]">{icon}</span>
        {label}
        <ChevronRightIcon
          className={`ml-auto h-3.5 w-3.5 text-[var(--text-muted,#6B645B)] transition-transform ${open ? 'rotate-90' : ''}`}
          aria-hidden="true"
        />
      </button>
      <div id={`${id}-content`} hidden={!open} className="px-4 pb-4 pt-1">
        {children}
      </div>
    </section>
  )
}
