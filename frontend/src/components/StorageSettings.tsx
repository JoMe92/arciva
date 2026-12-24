import { useQuery } from '@tanstack/react-query'
import { fetchStorageSpace } from '../shared/api/storageSpace'
import { formatBytes } from '../shared/formatBytes'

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
      <h3 className="text-[15px] font-semibold">Storage</h3>
      {data ? (
        <>
          <progress
            aria-label="Used storage"
            max={data.total_bytes}
            value={data.used_bytes}
            className="ai-progress block h-1.5 w-full"
          />
          <p className="flex flex-wrap justify-between gap-x-4 text-[13px]">
            <span>
              {formatBytes(data.used_bytes)} of {formatBytes(data.total_bytes)} used
            </span>
            <span className="font-semibold">{formatBytes(data.free_bytes)} free</span>
          </p>
          {data.photos_left !== null && data.photo_bytes !== null ? (
            <p className="text-[13px] text-text-muted">
              Room for about {data.photos_left.toLocaleString('en')} more{' '}
              {data.photos_left === 1 ? 'photo' : 'photos'}. Your latest ones take{' '}
              {formatBytes(data.photo_bytes)} each, with previews.
            </p>
          ) : null}
          {data.free_bytes < ALMOST_FULL ? (
            <p className="message message--warning">
              The disk is almost full. Photos that you delete in the trash make space.
            </p>
          ) : null}
        </>
      ) : error ? (
        <p role="alert" className="field-error">
          {error.message}
        </p>
      ) : (
        <p role="status" className="text-[13px] text-text-muted">
          Checking the storage…
        </p>
      )}
    </section>
  )
}
