import React from 'react'

type EmptyStateAction = { label: string; onSelect: () => void }

/** What a page without content is for, and what to do first. */
export default function EmptyState({
  icon,
  title,
  children,
  action,
  secondAction,
  extra,
}: {
  icon: React.ReactNode
  title: string
  children?: React.ReactNode
  action?: EmptyStateAction
  secondAction?: EmptyStateAction
  extra?: React.ReactNode
}) {
  const button = 'h-11 rounded-full border px-5 text-sm font-semibold'
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 p-6 text-center short:py-2">
      <span
        className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--sand-100,#F3EBDD)] text-[var(--text-muted,#6B645B)] short:hidden [&>svg]:h-6 [&>svg]:w-6"
        aria-hidden="true"
      >
        {icon}
      </span>
      <h2 className="text-base font-semibold">{title}</h2>
      {children ? <p className="text-sm text-[var(--text-muted,#6B645B)]">{children}</p> : null}
      {action || secondAction ? (
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          {action ? (
            <button
              type="button"
              onClick={action.onSelect}
              className={`${button} border-transparent bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)]`}
            >
              {action.label}
            </button>
          ) : null}
          {secondAction ? (
            <button
              type="button"
              onClick={secondAction.onSelect}
              className={`${button} border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] hover:border-[var(--text-muted,#6B645B)]`}
            >
              {secondAction.label}
            </button>
          ) : null}
        </div>
      ) : null}
      {extra}
    </div>
  )
}
