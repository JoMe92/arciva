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

const REFRESH_MS = 500
const SHOWN_FAILED = 100
const SHOWN_FOLDERS = 200

const number = (value: number) => value.toLocaleString('en')

function FolderLine({ folder }: { folder: QueueFolder }) {
  const { name, total, done, failed } = folder
  return (
    <li className="px-3 py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-body font-semibold">
          {name || 'Without a folder'}
        </span>
        <span className="flex-shrink-0 text-caption tabular-nums text-text-muted">
          {done === total ? 'Uploaded' : `${number(done)} of ${number(total)}`}
          {failed ? `, ${number(failed)} failed` : ''}
        </span>
      </div>
      <ImportBar percent={(100 * done) / total} label={name || 'Without a folder'} />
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
      title="Import queue"
      onClose={onClose}
      footerLeft={
        running ? (
          <button type="button" onClick={stopImport} className="btn btn--danger-plain">
            Stop import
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
              {halt ? 'Go on' : 'Pause'}
            </button>
          ) : null}
          <button type="button" onClick={onClose} className="btn btn--secondary">
            Close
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
          <h3 className={heading}>1. Upload</h3>
          {state ? (
            <>
              <p className="text-body tabular-nums">
                {number(state.done)} of {countLabel(state.total)} ·{' '}
                {formatBytes(state.bytes - state.bytesLeft)} of {formatBytes(state.bytes)}
              </p>
              <ImportBar percent={state.percent} label="Uploaded photos" />
              <p className="text-caption text-text-muted">
                {running
                  ? `${number(queue.waiting)} waiting. Keep this page open until all are uploaded.`
                  : 'You can close this page.'}
              </p>
            </>
          ) : (
            <p className="text-body text-text-muted">Nothing is being uploaded from this window.</p>
          )}
        </section>

        <section>
          <h3 className={heading}>2. Prepare on the server</h3>
          <p className="text-body tabular-nums">
            {waiting ? `${countLabel(waiting)} waiting` : 'Nothing is waiting.'}
          </p>
          <p className="text-caption text-text-muted">
            The server reads each photo and makes its previews. This goes on when the page is
            closed.
          </p>
        </section>

        {queue.now.length ? (
          <section>
            <h3 className={heading}>Now</h3>
            <ul className="divide-y divide-border rounded-card border border-border">
              {queue.now.map(({ key, name, percent }) => (
                <li key={key} className="px-3 py-2">
                  <div className="flex justify-between gap-3 text-body">
                    <span className="min-w-0 truncate">{name}</span>
                    <span className="flex-shrink-0 tabular-nums text-text-muted">{percent} %</span>
                  </div>
                  <ImportBar percent={percent} label={name} />
                </li>
              ))}
            </ul>
            {queue.next.length ? (
              <p className="mt-2 break-words text-caption text-text-muted">
                Next: {queue.next.join(', ')}
                {queue.waiting > queue.next.length
                  ? ` and ${number(queue.waiting - queue.next.length)} more`
                  : ''}
              </p>
            ) : null}
          </section>
        ) : null}

        {failed.length ? (
          <section>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-subhead">{countLabel(failed.length)} not imported</h3>
              <button
                type="button"
                onClick={() => retryImport(queryClient)}
                className="btn btn--plain"
              >
                Try again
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
                And {number(failed.length - SHOWN_FAILED)} more
              </p>
            ) : null}
          </section>
        ) : null}

        {folders.length > 1 ? (
          <section>
            <h3 className={heading}>Folders</h3>
            <ul
              aria-label="Folders"
              className="divide-y divide-border rounded-card border border-border"
            >
              {folders.slice(0, SHOWN_FOLDERS).map((folder) => (
                <FolderLine key={folder.name} folder={folder} />
              ))}
            </ul>
            {folders.length > SHOWN_FOLDERS ? (
              <p className="mt-2 text-caption text-text-muted">
                And {number(folders.length - SHOWN_FOLDERS)} more folders
              </p>
            ) : null}
          </section>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
