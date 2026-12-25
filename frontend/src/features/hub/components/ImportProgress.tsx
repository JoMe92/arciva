import { ImportIcon } from '../../workspace/components/icons'
import { formatBytes } from '../../../shared/formatBytes'
import { useImport } from '../importPhotos'
import { haltText, showQueue, useServerState } from '../importProgress'
import { useTimeLeft } from '../timeLeft'
import { countLabel } from '../utils'
import ImportBar from './ImportBar'
import { t } from '../../../shared/i18n'
import { LOCALE } from '../../../shared/language'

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
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 p-6 text-center short:py-2">
      <span
        className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--sand-100,#F3EBDD)] text-text-muted short:hidden [&>svg]:h-6 [&>svg]:w-6"
        aria-hidden="true"
      >
        <ImportIcon />
      </span>
      <h2 className="text-headline">
        {uploading
          ? uploading.halt
            ? t('Import of {value}', { value: countLabel(uploading.total) })
            : t('Importing {value}', { value: countLabel(uploading.total) })
          : t('Preparing {waiting}', { waiting: countLabel(waiting) })}
      </h2>
      {uploading ? (
        <div className="w-full">
          <ImportBar percent={uploading.percent} label={t('Uploaded photos')} />
          <p className="flex justify-between gap-3 text-caption tabular-nums text-text-muted">
            <span>
              {t('{done} of {total} uploaded', {
                done: uploading.done.toLocaleString(LOCALE),
                total: uploading.total.toLocaleString(LOCALE),
              })}
            </span>
            <span>
              {t('{value} of {value2}', {
                value: formatBytes(uploading.bytes - uploading.bytesLeft),
                value2: formatBytes(uploading.bytes),
              })}
            </span>
          </p>
          {timeLeft ? (
            <p className="mt-1 text-body font-semibold">
              {timeLeft[0].toUpperCase() + timeLeft.slice(1)}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="text-body text-text-muted">
        {uploading?.halt
          ? haltText(uploading.halt)
          : uploading
            ? t(
                'The first photos appear here in a moment. You can go on working, but keep this page open until all are uploaded.'
              )
            : t('Everything is uploaded. The photos appear here one after another.')}
      </p>
      <button type="button" onClick={() => showQueue(true)} className="btn btn--secondary">
        {t('Show queue')}
      </button>
    </div>
  )
}
