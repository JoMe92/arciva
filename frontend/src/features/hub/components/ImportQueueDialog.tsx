import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import List, { ListRow } from '../../../components/List'
import ModalShell from '../../../components/modals/ModalShell'
import Section from '../../../components/Section'
import { formatBytes, formatNumber, formatPercent } from '../../../shared/format'
import WarningIcon from '../../../shared/icons/WarningIcon'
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
import { t } from '../../../shared/i18n'

const REFRESH_MS = 500
const SHOWN_FAILED = 100
const SHOWN_FOLDERS = 200

function FolderLine({ folder }: { folder: QueueFolder }) {
  const { total, done, failed } = folder
  const name = folder.name || t('Without a folder')
  return (
    <ListRow
      title={name}
      detail={
        <span className="tabular-nums">
          {done === total
            ? t('Uploaded')
            : t('{value} of {value2}', { value: formatNumber(done), value2: formatNumber(total) })}
          {failed ? `, ${t('{value} failed', { value: formatNumber(failed) })}` : ''}
        </span>
      }
    >
      <ImportBar percent={(100 * done) / total} label={name} />
    </ListRow>
  )
}

/** Everything that is imported: what is on its way, what waits and what failed. */
export default function ImportQueueDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const state = useImport()
  const server = useServerQueue()
  const running = state?.running ?? false
  const [live, setLive] = useState(readQueue)
  const [shownFailed, setShownFailed] = useState(SHOWN_FAILED)
  const [shownFolders, setShownFolders] = useState(SHOWN_FOLDERS)
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setLive(readQueue()), REFRESH_MS)
    return () => clearInterval(timer)
  }, [running])

  // The last upload can finish between two refreshes.
  const queue = running ? live : readQueue()
  const waiting = server?.waiting ?? 0
  const halt = state?.halt
  const failed = state?.failed ?? []
  // Those that still have something to do are what somebody looks for.
  const folders = [...queue.folders].sort(
    (a, b) => Number(a.done === a.total) - Number(b.done === b.total)
  )

  return createPortal(
    <ModalShell
      title={t('Import queue')}
      subtitle={running ? t('Closing the queue does not stop the import.') : undefined}
      onClose={onClose}
      footerLeft={
        running ? (
          <button type="button" onClick={stopImport} className="btn btn--danger-plain">
            {t('Stop import')}
          </button>
        ) : null
      }
      done={!running}
      footerRight={
        running ? (
          <>
            <button
              type="button"
              onClick={halt ? resumeImport : pauseImport}
              className={`btn ${halt ? 'btn--primary' : 'btn--secondary'}`}
            >
              {halt ? t('Go on') : t('Pause')}
            </button>
            <button type="button" onClick={onClose} className="btn btn--secondary">
              {t('Hide queue')}
            </button>
          </>
        ) : null
      }
    >
      {halt && running ? (
        <p role="status" className="message message--warning mb-4">
          {haltText(halt)}
        </p>
      ) : null}
      <div>
        <Section title={t('1. Upload')}>
          {state ? (
            <>
              <p className="text-body tabular-nums">
                {t('{value} of {value2} · {value3} of {value4}', {
                  value: formatNumber(state.done),
                  value2: countLabel(state.total),
                  value3: formatBytes(state.bytes - state.bytesLeft),
                  value4: formatBytes(state.bytes),
                })}
              </p>
              <ImportBar percent={state.percent} label={t('Uploaded photos')} />
              {running ? (
                <p className="text-caption text-text-muted">
                  {t('{value} waiting. Keep Arciva open until all are uploaded.', {
                    value: formatNumber(queue.waiting),
                  })}
                </p>
              ) : null}
              {failed.length ? (
                <div className="message message--warning flex flex-wrap items-center justify-between gap-2">
                  <p role="alert" className="flex items-center gap-2">
                    <WarningIcon className="h-5 w-5 shrink-0" />
                    {t('{value} not imported', { value: countLabel(failed.length) })}
                  </p>
                  <button
                    type="button"
                    onClick={() => retryImport(queryClient)}
                    className="btn btn--secondary"
                  >
                    {t('Try again')}
                  </button>
                </div>
              ) : !running ? (
                <p role="status" className="text-caption text-text-muted">
                  {t('All have arrived.')}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-body text-text-muted">
              {t('Nothing is being uploaded from this window.')}
            </p>
          )}
        </Section>

        <Section
          title={t('2. Prepare on the server')}
          hint={t('The server makes previews of the photos that have arrived.')}
        >
          <p className="text-body tabular-nums">
            {waiting
              ? t('{value} waiting', { value: countLabel(waiting) })
              : t('Nothing is waiting.')}
          </p>
        </Section>

        {queue.now.length ? (
          <Section title={t('Now')}>
            <List>
              {queue.now.map(({ key, name, percent }) => (
                <ListRow
                  key={key}
                  title={name}
                  detail={<span className="tabular-nums">{formatPercent(percent / 100)}</span>}
                >
                  <ImportBar percent={percent} label={name} />
                </ListRow>
              ))}
            </List>
            {queue.next.length ? (
              <p className="break-words text-caption text-text-muted">
                {queue.waiting > queue.next.length
                  ? t('Next: {next} and {value} more', {
                      next: queue.next.join(', '),
                      value: formatNumber(queue.waiting - queue.next.length),
                    })
                  : t('Next: {next}', { next: queue.next.join(', ') })}
              </p>
            ) : null}
          </Section>
        ) : null}

        {failed.length ? (
          <Section title={t('Failed uploads')}>
            <List label={t('Failed uploads')}>
              {failed.slice(0, shownFailed).map(({ name, reason }, index) => (
                <ListRow key={index} title={name} detail={reason} />
              ))}
            </List>
            {failed.length > shownFailed ? (
              <button
                type="button"
                onClick={() => setShownFailed(shownFailed + SHOWN_FAILED)}
                className="btn btn--plain w-full"
              >
                {t('Show more failed uploads ({hidden} left)', {
                  hidden: formatNumber(failed.length - shownFailed),
                })}
              </button>
            ) : null}
          </Section>
        ) : null}

        {folders.length > 1 || folders[0]?.name ? (
          <Section title={t('Folders')}>
            <List label={t('Folders')}>
              {folders.slice(0, shownFolders).map((folder) => (
                <FolderLine key={folder.name} folder={folder} />
              ))}
            </List>
            {folders.length > shownFolders ? (
              <button
                type="button"
                onClick={() => setShownFolders(shownFolders + SHOWN_FOLDERS)}
                className="btn btn--plain w-full"
              >
                {t('Show more folders ({hidden} left)', {
                  hidden: formatNumber(folders.length - shownFolders),
                })}
              </button>
            ) : null}
          </Section>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
