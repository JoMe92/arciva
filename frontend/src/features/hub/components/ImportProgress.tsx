import ProgressState from '../../../components/ProgressState'
import { ImportIcon } from '../../workspace/components/icons'
import { useImport } from '../importPhotos'
import { haltText, showQueue, useServerState } from '../importProgress'
import { useTimeLeft } from '../timeLeft'
import { countLabel } from '../utils'
import ImportBar from './ImportBar'
import { t } from '../../../shared/i18n'
import { formatBytes, formatNumber } from '../../../shared/format'

/** Takes the place of an empty page until the first photos of an import can be shown. */
export default function ImportProgress() {
  const state = useImport()
  const { data: server, dataUpdatedAt } = useServerState()
  const uploading = state?.running ? state : null
  const waiting = server?.waiting ?? 0
  const timeLeft = useTimeLeft(
    uploading && !uploading.halt ? `sending ${uploading.round}` : null,
    uploading?.bytesLeft ?? 0,
    dataUpdatedAt
  )
  return (
    <ProgressState
      icon={<ImportIcon />}
      title={
        uploading
          ? uploading.halt
            ? t('Import of {value}', { value: countLabel(uploading.total) })
            : t('Importing {value}', { value: countLabel(uploading.total) })
          : t('Preparing {waiting}', { waiting: countLabel(waiting) })
      }
      bar={
        uploading ? <ImportBar percent={uploading.percent} label={t('Uploaded photos')} /> : null
      }
      facts={
        uploading ? (
          <>
            <span>
              {t('{done} of {total} uploaded', {
                done: formatNumber(uploading.done),
                total: formatNumber(uploading.total),
              })}
            </span>
            <span>
              {t('{value} of {value2}', {
                value: formatBytes(uploading.bytes - uploading.bytesLeft),
                value2: formatBytes(uploading.bytes),
              })}
            </span>
          </>
        ) : null
      }
      action={
        <button type="button" onClick={() => showQueue(true)} className="btn btn--secondary">
          {t('Show queue')}
        </button>
      }
    >
      {uploading && timeLeft ? (
        <p className="text-body font-semibold">{timeLeft[0].toUpperCase() + timeLeft.slice(1)}</p>
      ) : null}
      <p className="text-body text-text-muted">
        {uploading?.halt
          ? haltText(uploading.halt)
          : uploading
            ? t(
                'The first photos appear here in a moment. You can go on working, but keep Arciva open until all are imported.'
              )
            : state?.failed.length
              ? t('{value} not imported', { value: countLabel(state.failed.length) })
              : t('All photos have arrived. They appear here one after another.')}
      </p>
    </ProgressState>
  )
}
