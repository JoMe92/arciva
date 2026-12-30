import ListProgress from '../../../components/ListProgress'
import { t } from '../../../shared/i18n'
import { formatNumber } from '../../../shared/format'

const TILES = 60

/** RAW and JPEG of a shot are two files. */
export function LoadingNotice({ loaded, total }: { loaded: number; total?: number | null }) {
  const count = !loaded
    ? undefined
    : total && total > loaded
      ? t('{loaded} of {all} files loaded…', {
          loaded: formatNumber(loaded),
          all: formatNumber(total),
        })
      : t('{loaded} files loaded, more are coming…', { loaded: formatNumber(loaded) })
  return <ListProgress label={t('Loading photos…')} loaded={loaded} total={total} count={count} />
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
