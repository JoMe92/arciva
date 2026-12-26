import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../../components/modals/ModalShell'
import { formatBytes } from '../../../shared/formatBytes'
import {
  pauseImport,
  readQueue,
  resumeImport,
  retryImport,
  stopImport,
  useImport,
  type QueueFolder,
} from '../importPhotos'
import { haltText, useServerQueue } from '../importProgress'
import { countLabel } from '../utils'
import ImportBar from './ImportBar'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'
import { LOCALE } from '../../../shared/language'

const REFRESH_MS = 500
const SHOWN_FAILED = 100
const SHOWN_FOLDERS = 200

const number = (value: number) => value.toLocaleString(LOCALE)

function FolderLine({ folder }: { folder: QueueFolder }) {
  const { name, total, done, failed } = folder
  return (
    <li className="px-3 py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-body font-semibold">
          {name || t('Without a folder')}
        </span>
        <span className="flex-shrink-0 text-caption tabular-nums text-text-muted">
          {done === total
            ? t('Uploaded')
            : t('{value} of {value2}', { value: number(done), value2: number(total) })}
          {failed ? `, ${t('{value} failed', { value: number(failed) })}` : ''}
        </span>
      </div>
      <ImportBar percent={(100 * done) / total} label={name || t('Without a folder')} />
    </li>
  )
}

/** Everything that is imported: what is on its way, what waits and what failed. */
export default function ImportQueueDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const state = useImport()
  const server = useServerQueue()
  const [queue, setQueue] = useState(readQueue)
  useEffect(() => {
    const timer = setInterval(() => setQueue(readQueue()), REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  const waiting = server?.waiting ?? 0
  const running = state?.running ?? false
  const halt = state?.halt
  const failed = state?.failed ?? []
  const heading = 'mb-2 text-subhead'
  // Those that still have something to do are what somebody looks for.
  const folders = [...queue.folders].sort(
    (a, b) => Number(a.done === a.total) - Number(b.done === b.total)
  )

  return createPortal(
    <ModalShell
      title={t('Import queue')}
      onClose={onClose}
      footerLeft={
        running ? (
          <button type="button" onClick={stopImport} className="btn btn--danger-plain">
            {t('Stop import')}
          </button>
        ) : null
      }
      footerRight={
        <>
          {running ? (
            <button
              type="button"
              onClick={halt ? resumeImport : pauseImport}
              className={`btn ${halt ? 'btn--primary' : 'btn--secondary'}`}
            >
              {halt ? t('Go on') : t('Pause')}
            </button>
          ) : null}
          <button type="button" onClick={onClose} className="btn btn--secondary">
            {t('Close')}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {halt && running ? (
          <p role="status" className="message message--warning">
            {haltText(halt)}
          </p>
        ) : null}

        <section>
          <h3 className={heading}>{t('1. Upload')}</h3>
          {state ? (
            <>
              <p className="text-body tabular-nums">
                {t('{value} of {value2} · {value3} of {value4}', {
                  value: number(state.done),
                  value2: countLabel(state.total),
                  value3: formatBytes(state.bytes - state.bytesLeft),
                  value4: formatBytes(state.bytes),
                })}
              </p>
              <ImportBar percent={state.percent} label={t('Uploaded photos')} />
              <p className="text-caption text-text-muted">
                {running
                  ? t('{value} waiting. Keep this page open until all are uploaded.', {
                      value: number(queue.waiting),
                    })
                  : t('You can close this page.')}
              </p>
            </>
          ) : (
            <p className="text-body text-text-muted">
              {t('Nothing is being uploaded from this window.')}
            </p>
          )}
        </section>

        <section>
          <h3 className={heading}>{t('2. Prepare on the server')}</h3>
          <p className="text-body tabular-nums">
            {waiting
              ? t('{value} waiting', { value: countLabel(waiting) })
              : t('Nothing is waiting.')}
          </p>
          <p className="text-caption text-text-muted">
            {t(
              'The server reads each photo and makes its previews. This goes on when the page is closed.'
            )}
          </p>
        </section>

        {queue.now.length ? (
          <section>
            <h3 className={heading}>{t('Now')}</h3>
            <ul className="divide-y divide-border rounded-card border border-border">
              {queue.now.map(({ key, name, percent }) => (
                <li key={key} className="px-3 py-2">
                  <div className="flex justify-between gap-3 text-body">
                    <span className="min-w-0 truncate">{name}</span>
                    <span className="flex-shrink-0 tabular-nums text-text-muted">
                      {formatPercent(percent / 100)}
                    </span>
                  </div>
                  <ImportBar percent={percent} label={name} />
                </li>
              ))}
            </ul>
            {queue.next.length ? (
              <p className="mt-2 break-words text-caption text-text-muted">
                {queue.waiting > queue.next.length
                  ? t('Next: {next} and {value} more', {
                      next: queue.next.join(', '),
                      value: number(queue.waiting - queue.next.length),
                    })
                  : t('Next: {next}', { next: queue.next.join(', ') })}
              </p>
            ) : null}
          </section>
        ) : null}

        {failed.length ? (
          <section>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-subhead">
                {t('{value} not imported', { value: countLabel(failed.length) })}
              </h3>
              <button
                type="button"
                onClick={() => retryImport(queryClient)}
                className="btn btn--plain"
              >
                {t('Try again')}
              </button>
            </div>
            <ul className="divide-y divide-border rounded-card border border-border">
              {failed.slice(0, SHOWN_FAILED).map(({ name, reason }, index) => (
                <li key={index} className="break-words px-3 py-2">
                  <span className="block text-body">{name}</span>
                  <span className="block text-caption text-danger">{reason}</span>
                </li>
              ))}
            </ul>
            {failed.length > SHOWN_FAILED ? (
              <p className="mt-2 text-caption text-text-muted">
                {t('And {value} more', { value: number(failed.length - SHOWN_FAILED) })}
              </p>
            ) : null}
          </section>
        ) : null}

        {folders.length > 1 ? (
          <section>
            <h3 className={heading}>{t('Folders')}</h3>
            <ul
              aria-label={t('Folders')}
              className="divide-y divide-border rounded-card border border-border"
            >
              {folders.slice(0, SHOWN_FOLDERS).map((folder) => (
                <FolderLine key={folder.name} folder={folder} />
              ))}
            </ul>
            {folders.length > SHOWN_FOLDERS ? (
              <p className="mt-2 text-caption text-text-muted">
                {t('And {value} more folders', { value: number(folders.length - SHOWN_FOLDERS) })}
              </p>
            ) : null}
          </section>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
