import { useQuery } from '@tanstack/react-query'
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

/** What a gallery needs on the gallery host, and whether it fits. Before it is made. */
export function GalleryNeed({
  photoIds,
  fullSize,
  downloads,
}: {
  photoIds: string[]
  fullSize: boolean
  downloads: boolean
}) {
  const need = useQuery({
    queryKey: ['gallery-need', fullSize, photoIds],
    queryFn: () => fetchGalleryNeed({ photo_ids: photoIds, full_size: fullSize }),
  })
  const space = useQuery({
    queryKey: GALLERY_SPACE_KEY,
    queryFn: fetchGallerySpace,
    staleTime: 60_000,
  })
  // An older server does not know it. The gallery can be made all the same.
  if (!need.data)
    return (
      <p role="status" className="field-hint">
        {need.isPending
          ? t('Checking space on the gallery host…')
          : t('The gallery host could not estimate the space needed.')}
      </p>
    )
  const { stored_bytes: stored, download_bytes: loaded } = need.data
  const free = space.data?.free_bytes ?? null
  const day = space.data?.day_bytes ?? null
  const size = formatBytes(stored)
  const times = day === null ? ENOUGH_DOWNLOADS : Math.ceil(day / loaded)
  return (
    <div role="status" className="space-y-2">
      {free !== null && stored > free ? (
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
      {downloads && day !== null && times < ENOUGH_DOWNLOADS ? (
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
