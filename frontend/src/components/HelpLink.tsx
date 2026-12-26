import type { ReactNode } from 'react'
import { GUIDES, type Guide } from '../shared/help'

/** Leads to a page of the guide, beside Arciva and without telling where it runs. */
export default function HelpLink({
  to,
  button = false,
  children,
}: {
  to: Guide
  /** Where it stands alone, such as in news above the page, and not in a sentence. */
  button?: boolean
  children?: ReactNode
}) {
  return (
    <a
      href={GUIDES[to]}
      target="_blank"
      rel="noopener noreferrer"
      className={button ? 'btn btn--secondary btn--compact' : 'underline'}
    >
      {children}
    </a>
  )
}
