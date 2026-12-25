import type { ReactNode } from 'react'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'

/**
 * Title at the top of the content of a page, always at the same place and in the same size.
 * Phones have the title in the header, so only the line below it is left there.
 */
export default function PageTitle({
  children,
  hint,
  className = '',
}: {
  children: string
  /** One line below: how many there are, or what the page is for. */
  hint?: ReactNode
  className?: string
}) {
  const { compact } = useCompactLayout()
  if (compact && !hint) return null
  return (
    <header className={className}>
      {compact ? null : <h1 className="text-title">{children}</h1>}
      {hint ? (
        <p className="text-body text-text-muted" aria-live="polite">
          {hint}
        </p>
      ) : null}
    </header>
  )
}
