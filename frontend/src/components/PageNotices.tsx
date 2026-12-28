import React, { useLayoutEffect, useRef } from 'react'
import { CloseIcon } from '../features/workspace/components/icons'
import { t } from '../shared/i18n'

/**
 * Room above the page for news that waits for an answer.
 *
 * It takes its height from the page instead of covering it: `--notices-height` makes
 * `.app-screen` smaller, and `--page-top` is where the page begins.
 */
export function PageNotices({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const area = ref.current
    if (!area) return
    const root = document.documentElement
    const clear = () => {
      root.style.removeProperty('--notices-height')
      root.style.removeProperty('--page-top')
      delete document.body.dataset.notices
    }
    const measure = () => {
      if (!area.childElementCount) return clear()
      const height = `${area.offsetHeight}px`
      root.style.setProperty('--notices-height', height)
      root.style.setProperty('--page-top', height)
      document.body.dataset.notices = 'shown'
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(area)
    return () => {
      observer.disconnect()
      clear()
    }
  }, [])
  return (
    <div ref={ref} className="page-notices">
      {children}
    </div>
  )
}

/** One piece of news in `PageNotices`: what happened, what to do, and a way to close it. */
export function PageNotice({
  title,
  children,
  actions,
  urgent = false,
  closeLabel = t('Close message'),
  onClose,
}: {
  title: string
  children?: React.ReactNode
  actions?: React.ReactNode
  /** Read out at once. */
  urgent?: boolean
  closeLabel?: string
  onClose: () => void
}) {
  return (
    <section
      role={urgent ? 'alert' : 'status'}
      className="safe-x border-b border-border bg-surface text-body text-text"
    >
      <div className="page-notices__row flex items-start gap-2 py-1 pl-4 pr-1">
        <div className="page-notices__content flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 py-2">
          <div className="min-w-0 flex-1 basis-64 hyphens-auto break-words">
            <strong className="font-semibold">{title}</strong>
            {children ? <div className="text-footnote text-text-muted">{children}</div> : null}
          </div>
          {/* If the text is too long for the area, only the text scrolls. */}
          {actions ? (
            <div className="page-notices__answers sticky bottom-0 -my-1 flex flex-wrap gap-2 bg-surface py-1 max-sm:w-full">
              {actions}
            </div>
          ) : null}
        </div>
        <div className="sticky top-1 bg-surface">
          <button
            type="button"
            aria-label={closeLabel}
            title={closeLabel}
            onClick={onClose}
            className="icon-button icon-button--plain"
          >
            <CloseIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  )
}
