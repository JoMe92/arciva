import { useEffect, useState } from 'react'
import { LOCALE } from '../../../shared/language'
import { t } from '../../../shared/i18n'

/** Most lists are complete before anybody could read a message about it. */
const PATIENCE_MS = 400
const TILES = 60

/** Says how much of a long list is there. RAW and JPEG of a shot are two files. */
export function LoadingNotice({ loaded, total }: { loaded: number; total?: number | null }) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), PATIENCE_MS)
    return () => window.clearTimeout(timer)
  }, [])
  if (!late) return null
  const all = total && total > loaded ? total.toLocaleString(LOCALE) : null
  return (
    <div
      role="status"
      className="safe-x flex shrink-0 items-center border-b border-border bg-surface text-footnote text-text-muted"
    >
      <p className="px-4 py-2">
        {!loaded
          ? t('Loading photos…')
          : all
            ? t('{loaded} of {all} files loaded…', { loaded: loaded.toLocaleString(LOCALE), all })
            : t('{loaded} files loaded, more are coming…', {
                loaded: loaded.toLocaleString(LOCALE),
              })}
      </p>
    </div>
  )
}

/** Grey tiles where the photos will be. */
export function PhotoGridSkeleton({ size, gap }: { size: number; gap: number }) {
  return (
    <div
      aria-hidden="true"
      data-testid="photos-loading"
      className="grid h-full animate-pulse content-start overflow-hidden"
      style={{
        gap,
        padding: gap,
        gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))`,
      }}
    >
      {Array.from({ length: TILES }, (_, index) => (
        <div key={index} className="aspect-square rounded-md bg-(--placeholder-bg-beige)" />
      ))}
    </div>
  )
}
