import type { ReactNode } from 'react'

/**
 * Work that fills an empty page or dialog: what happens, the bar, the numbers below it, and
 * what comes next. The same order everywhere.
 */
export default function ProgressState({
  icon,
  title,
  bar,
  facts,
  children,
  action,
}: {
  icon: ReactNode
  title: string
  /** Left out while there is nothing to measure or wait for. */
  bar?: ReactNode
  /** One or two short ones, at the ends of the line below the bar. */
  facts?: ReactNode
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="m-auto flex w-full max-w-md flex-col items-center gap-3 p-6 text-center short:py-2">
      <span
        className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full bg-surface-muted text-text-muted short:hidden [&>svg]:h-6 [&>svg]:w-6"
        aria-hidden="true"
      >
        {icon}
      </span>
      <div role="status">
        <h2 className="text-headline">{title}</h2>
      </div>
      {bar ? (
        <div className="w-full">
          {bar}
          {facts ? (
            <div className="flex justify-between gap-3 text-caption tabular-nums text-text-muted">
              {facts}
            </div>
          ) : null}
        </div>
      ) : null}
      {children}
      {action}
    </div>
  )
}
