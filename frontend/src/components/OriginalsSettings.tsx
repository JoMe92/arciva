import { useQuery } from '@tanstack/react-query'
import { fetchOriginalsPlace, type OriginalsState } from '../shared/api/processing'
import { formatBytes } from '../shared/formatBytes'

const PROBLEMS: Record<Exclude<OriginalsState, 'connected'>, string> = {
  not_prepared:
    'This folder is not prepared yet. Run the command from the documentation on the server.',
  not_connected:
    'Not connected. You can look at your photos, but imports wait, and exports and full size need the originals.',
  not_writable: 'Arciva is not allowed to write to this folder.',
}

/** Where the originals are, if the server keeps them on a drive of their own. */
export default function OriginalsSettings() {
  const { data } = useQuery({
    queryKey: ['originals-place'],
    queryFn: fetchOriginalsPlace,
    // Somebody may be plugging in the drive.
    refetchInterval: 10_000,
  })
  if (!data || (!data.chosen && data.state === 'connected')) return null
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">Storage of the originals</h3>
      {data.folder ? <p className="break-all font-mono text-[13px]">{data.folder}</p> : null}
      {data.state === 'connected' ? (
        <p className="text-[13px] text-text-muted">
          Connected.
          {data.free_bytes !== null && data.total_bytes !== null
            ? ` ${formatBytes(data.free_bytes)} of ${formatBytes(data.total_bytes)} are free.`
            : null}
        </p>
      ) : (
        <p role="status" className="message message--warning">
          {PROBLEMS[data.state]}
        </p>
      )}
    </section>
  )
}
