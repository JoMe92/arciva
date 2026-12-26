import type { ReactNode } from 'react'
import { t } from '../shared/i18n'

/**
 * In place of content that could not be loaded: a page, a list, or a part of a panel. Says what is
 * missing, and always has a way to try it again.
 */
export default function LoadFailed({
  children,
  onRetry,
  busy = false,
  className = '',
}: {
  children: ReactNode
  onRetry: () => unknown
  /** It is being tried right now. */
  busy?: boolean
  /** Only for the room around it. */
  className?: string
}) {
  return (
    <div
      role="alert"
      className={`message message--danger flex flex-wrap items-center gap-x-3 gap-y-2 text-left ${className}`}
    >
      <p className="min-w-0 flex-1 basis-48 break-words">{children}</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void onRetry()}
        className="btn btn--secondary"
      >
        {t('Try again')}
      </button>
    </div>
  )
}
