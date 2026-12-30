import NoConnection from './NoConnection'
import { useNoConnection } from '../shared/hooks/useNoConnection'

/**
 * In place of a page or list that is on its way, and whose shape nobody knows yet: one sentence
 * in the middle of the free room. Where the shape is known, grey shapes of it are better. Without
 * a connection, it says so.
 */
export default function Loading({
  children,
  inlineOfflineHint,
}: {
  children: string
  /** In a row or panel, say what will load when the connection is back. */
  inlineOfflineHint?: string
}) {
  if (useNoConnection()) return <NoConnection inlineHint={inlineOfflineHint} />
  return (
    <p
      role="status"
      className={
        inlineOfflineHint
          ? 'shrink-0 text-footnote text-text-muted'
          : 'm-auto p-6 text-center text-body text-text-muted'
      }
    >
      {children}
    </p>
  )
}
