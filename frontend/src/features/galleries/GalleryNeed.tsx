import type { Ref } from 'react'
import { useQuery } from '@tanstack/react-query'
import WarningIcon from '../../shared/icons/WarningIcon'
import {
  fetchGalleryNeed,
  fetchGallerySpace,
  GALLERY_SPACE_KEY,
} from '../../shared/api/galleryHost'
import { formatBytes, formatNumber } from '../../shared/format'
import { count, t } from '../../shared/i18n'

const GB = 1000 ** 3
/** From so many complete downloads on, the limit of a day is no concern. */
const ENOUGH_DOWNLOADS = 3

type Estimate = {
  photoIds: string[]
  fullSize: boolean
  downloads: boolean
}

function useEstimate({ photoIds, fullSize, downloads }: Estimate) {
  const need = useQuery({
    queryKey: ['gallery-need', fullSize, photoIds],
    queryFn: () => fetchGalleryNeed({ photo_ids: photoIds, full_size: fullSize }),
  })
  const space = useQuery({
    queryKey: GALLERY_SPACE_KEY,
    queryFn: fetchGallerySpace,
    staleTime: 60_000,
  })
  const free = space.data?.free_bytes ?? null
  const day = space.data?.day_bytes ?? null
  const stored = need.data?.stored_bytes
  const loaded = need.data?.download_bytes
  const times = day === null || !loaded ? ENOUGH_DOWNLOADS : Math.ceil(day / loaded)
  return {
    pending: need.isPending,
    size: formatBytes(stored),
    loaded,
    free,
    day,
    times,
    lowSpace: free !== null && stored !== undefined && stored > free,
    limited: downloads && times < ENOUGH_DOWNLOADS,
  }
}

/** Keep one place for the estimate, including when both limits are reached. */
export function GalleryNeedButton({
  buttonRef,
  onReview,
  disabled,
  ...options
}: Estimate & {
  buttonRef: Ref<HTMLButtonElement>
  onReview: () => void
  disabled: boolean
}) {
  const { pending, size, loaded, lowSpace, limited } = useEstimate(options)
  const summary = pending
    ? t('Checking space…')
    : loaded === undefined
      ? t('Space unknown')
      : lowSpace && limited
        ? t('Low space · daily limit')
        : lowSpace
          ? t('Not enough space')
          : limited
            ? t('Daily download limit')
            : t('Space needed: {size}', { size })
  return (
    <div className="w-68 max-w-full" role="status">
      <button
        type="button"
        ref={buttonRef}
        onClick={onReview}
        disabled={disabled}
        className="btn btn--secondary w-full px-2 text-footnote"
      >
        {lowSpace || limited ? <WarningIcon className="size-5 text-warning-text" /> : null}
        {summary}
        <span className="sr-only">{t('Storage and traffic')}</span>
      </button>
    </div>
  )
}

/** What a gallery needs on the gallery host, and whether it fits. Before it is made. */
export function GalleryNeed(options: Estimate) {
  const { pending, size, loaded, free, day, times, lowSpace, limited } = useEstimate(options)
  // An older server does not know it. The gallery can be made all the same.
  if (loaded === undefined)
    return (
      <p role="status" className="field-hint">
        {pending
          ? t('Checking space on the gallery host…')
          : t('The gallery host could not estimate the space needed.')}
      </p>
    )
  return (
    <div role="status" className="space-y-2">
      {lowSpace ? (
        <p className="message message--warning">
          {t(
            'These photos probably do not fit. They need about {size}, and the gallery host has {free} left. Choose fewer photos or a smaller size, or delete old galleries. The owner of the server can enlarge the storage in the settings, under Sharing.',
            { size, free: formatBytes(free) }
          )}
        </p>
      ) : (
        <p className="field-hint">
          {free === null
            ? t('Needs about {size} on the gallery host.', { size })
            : t('Needs about {size} on the gallery host, which has {free} left.', {
                size,
                free: formatBytes(free),
              })}
        </p>
      )}
      {limited && day !== null ? (
        <p className="message message--warning">
          {count(
            times,
            'All photos together are about {size}. After {n} complete download, downloads pause until the next day, because the limit is {limit} GB a day. The owner of the server can change it in the settings, under Sharing.',
            'All photos together are about {size}. After {n} complete downloads, downloads pause until the next day, because the limit is {limit} GB a day. The owner of the server can change it in the settings, under Sharing.',
            { size: formatBytes(loaded), limit: formatNumber(day / GB) }
          )}
        </p>
      ) : null}
    </div>
  )
}
