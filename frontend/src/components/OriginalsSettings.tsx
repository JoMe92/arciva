import { useQuery } from '@tanstack/react-query'
import { fetchOriginalsPlace, type OriginalsState } from '../shared/api/processing'
import { t } from '../shared/i18n'

const PROBLEMS: Record<Exclude<OriginalsState, 'connected'>, string> = {
  not_prepared: t(
    'This folder is not prepared yet. Run the command from the documentation on the server.'
  ),
  not_connected: t(
    'Not connected. You can look at your photos, but imports wait, and exports and full size need the originals.'
  ),
  not_writable: t('Arciva is not allowed to write to this folder.'),
  taken_over: t(
    'Another computer has taken over this drive. This is the earlier server, and it accepts no changes.'
  ),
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
      <h3 className="text-[15px] font-semibold">{t('Storage of the originals')}</h3>
      {data.folder ? <p className="break-all font-mono text-[13px]">{data.folder}</p> : null}
      {data.state === 'connected' ? (
        <p className="text-[13px] text-text-muted">{t('Connected.')}</p>
      ) : (
        <p role="status" className="message message--warning">
          {PROBLEMS[data.state]}
        </p>
      )}
    </section>
  )
}
