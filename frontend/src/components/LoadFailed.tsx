import { useState, type ReactNode } from 'react'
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
  const [retrying, setRetrying] = useState(false)
  const pending = busy || retrying
  const retry = () => {
    const request = onRetry()
    // Some views replace this message themselves. Others return the request and keep it here.
    if (request instanceof Promise) {
      setRetrying(true)
      const done = () => setRetrying(false)
      void request.then(done, done)
    }
  }

  return (
    <div
      role="alert"
      className={`message message--danger flex flex-wrap items-center gap-x-3 gap-y-2 text-left ${className}`}
    >
      <p className="min-w-0 flex-1 basis-48 break-words">{children}</p>
      <button
        type="button"
        disabled={pending}
        aria-busy={pending}
        onClick={retry}
        className="btn btn--secondary"
      >
        {pending ? t('Trying again…') : t('Try again')}
      </button>
    </div>
  )
}
