import { useQuery } from '@tanstack/react-query'
import { fetchStorageSpace } from '../shared/api/storageSpace'
import { formatBytes } from '../shared/formatBytes'
import { count, t } from '../shared/i18n'

const ALMOST_FULL = 10 * 1024 ** 3

/** How full the disk is, and how many more photos fit on it. */
export default function StorageSettings() {
  const { data, error } = useQuery({
    queryKey: ['storage-space'],
    queryFn: fetchStorageSpace,
    // An import may be running.
    refetchInterval: 10_000,
  })
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">{t('Storage')}</h3>
      {data ? (
        <>
          <progress aria-label={t('Used storage')} max={data.total_bytes} value={data.used_bytes} />
          <p className="flex flex-wrap justify-between gap-x-4 text-[13px]">
            <span>
              {t('{value} of {value2} used', {
                value: formatBytes(data.used_bytes),
                value2: formatBytes(data.total_bytes),
              })}
            </span>
            <span className="font-semibold">
              {t('{value} free', { value: formatBytes(data.free_bytes) })}
            </span>
          </p>
          {data.photos_left !== null && data.photo_bytes !== null ? (
            <p className="text-[13px] text-text-muted">
              {count(
                data.photos_left,
                'Room for about {n} more photo. Your latest ones take {value} each, with previews.',
                'Room for about {n} more photos. Your latest ones take {value} each, with previews.',
                { value: formatBytes(data.photo_bytes) }
              )}
            </p>
          ) : null}
          {data.free_bytes < ALMOST_FULL ? (
            <p className="message message--warning">
              {t('The disk is almost full. Photos that you delete in the trash make space.')}
            </p>
          ) : null}
        </>
      ) : error ? (
        <p role="alert" className="field-error">
          {error.message}
        </p>
      ) : (
        <p role="status" className="text-[13px] text-text-muted">
          {t('Checking the storage…')}
        </p>
      )}
    </section>
  )
}
