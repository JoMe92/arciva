import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useDamagedPhotos } from '../damagedPhotos'
import { forgetImport, holdResult, resumeImport, retryImport, useImport } from '../importPhotos'
import { haltText, namesOf, showQueue, useQueueOpen, useServerState } from '../importProgress'
import { useProgressSlot } from '../progressSlot'
import { useTimeLeft } from '../timeLeft'
import { countLabel } from '../utils'
import AnalysisStatus from '../../ai/AnalysisStatus'
import { expectChanges } from '../../../shared/hooks/useChanges'
import { AI_KEY, useAi } from '../../ai/useAi'
import ImportBar from './ImportBar'
import ImportQueueDialog from './ImportQueueDialog'
import ProgressButton, { type ProgressSign } from './ProgressButton'
import { formatNumber } from '../../../shared/format'
import { count, t } from '../../../shared/i18n'

const READY_VISIBLE_MS = 8000

type Phase = 'sending' | 'preparing' | 'failed' | 'done' | 'ready'

/** The ring in the header, and what opens from it. */
function ImportRing({ queueOpen }: { queueOpen: boolean }) {
  const queryClient = useQueryClient()
  const state = useImport()
  const uploading = state?.running ?? false
  const { data: server, dataUpdatedAt, refetch } = useServerState()
  const waiting = server?.waiting ?? 0

  /** The most photos that waited, to tell how many of them are ready. */
  const [most, setMost] = useState(0)
  const [ready, setReady] = useState(false)
  if (waiting > most) {
    setMost(waiting)
    setReady(false)
  } else if (most && !waiting && !uploading) {
    setMost(0)
    // Otherwise the number of imported photos is still shown.
    setReady(!state)
  }
  useEffect(() => {
    // What arrived last is not in the answer yet.
    if (!uploading) void refetch()
  }, [refetch, uploading])
  useEffect(() => {
    if (!ready) return
    // After a reload, nothing else knows which photos were waiting.
    void queryClient.invalidateQueries({
      predicate: ({ queryKey }) => /^(imagehub-(?!assets)|projects$)/.test(String(queryKey[0])),
    })
    // The lists of the library only load what is new.
    expectChanges()
    // It begins with the photos only now.
    void queryClient.invalidateQueries({ queryKey: AI_KEY })
  }, [queryClient, ready])
  // Nothing disappears while somebody reads it.
  const [open, setOpen] = useState(false)
  const reading = open || queueOpen
  useEffect(() => {
    if (!ready || reading) return
    const timer = setTimeout(() => setReady(false), READY_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [reading, ready])
  useEffect(() => {
    holdResult(reading)
    return () => holdResult(false)
  }, [reading])

  // It stays after the import is forgotten, as the time is measured for each one.
  const [round, setRound] = useState(0)
  if (state && state.round !== round) setRound(state.round)
  const slot = useProgressSlot()
  const ai = useAi().data
  const analyzing = ai?.enabled && !ai.problem ? ai.waiting : 0
  // They have a message of their own, which must not say the opposite.
  const { photos: damaged } = useDamagedPhotos()
  const failed = state?.failed ?? []
  const phase: Phase | null = uploading
    ? 'sending'
    : failed.length
      ? 'failed'
      : waiting
        ? 'preparing'
        : state
          ? 'done'
          : ready && !damaged.length
            ? 'ready'
            : null
  const { total = 0, done = 0, known = 0 } = state ?? {}
  const added = done - known
  const inProject = Boolean(state?.projects.length)
  const halt = phase === 'sending' ? (state?.halt ?? null) : null
  const left = total - done - failed.length
  const timeLeft = useTimeLeft(
    (phase === 'sending' && !halt) || phase === 'preparing' ? `${phase} ${round}` : null,
    // Bytes, as one percent of a large import can take many minutes.
    phase === 'sending' ? (state?.bytesLeft ?? 0) : waiting,
    dataUpdatedAt
  )
  // One ring is enough: the photos come first, then what the AI finds in them.
  if (!phase) return <AnalysisStatus waiting={analyzing} />
  if (!slot) return null

  const isAway = server !== undefined && server.originals !== 'connected'
  const stopped = phase === 'preparing' && (server?.running === false || isAway)
  const elsewhere = !uploading && (server?.uploading ?? 0) > 0
  const title = {
    sending: halt
      ? t('Import paused, {left} left', { left: formatNumber(left) })
      : t('Importing {value} of {total}', {
          value: formatNumber(Math.min(done + failed.length + 1, total)),
          total: formatNumber(total),
        }),
    failed: t('{value} not imported', { value: countLabel(failed.length) }),
    preparing: stopped
      ? t('{value} waiting', { value: countLabel(waiting) })
      : t('Preparing photos, {waiting} left', { waiting: formatNumber(waiting) }),
    done: added
      ? t('{value} imported', { value: countLabel(added) })
      : count(known, '{n} photo was already here', '{n} photos were already here'),
    ready: t('All photos are ready'),
  }[phase]
  const knownNote = !known
    ? null
    : added
      ? count(
          known,
          '{n} more was already in your library',
          '{n} more were already in your library'
        )
      : inProject
        ? count(
            known,
            'It is in your library and in the project.',
            'They are in your library and in the project.'
          )
        : count(known, 'It was already in your library', 'All were already in your library')
  const note = {
    sending: halt
      ? haltText(halt)
      : t(
          'You can go on working: the import continues while this is closed. Only keep Arciva open until all photos are imported.'
        ),
    failed: null,
    preparing: stopped
      ? isAway
        ? t(
            'The storage with the originals is not connected. Your photos are safe and continue once it is back.'
          )
        : t(
            'The server is not processing photos at the moment. They are safe and continue once it runs again.'
          )
      : elsewhere
        ? t('Another window or device is still importing. Keep Arciva open there.')
        : t(
            'All photos have arrived and appear one after another. You can go on working. Nothing is lost if you close Arciva.'
          ),
    done: knownNote,
    ready: analyzing ? t('The AI now describes them and suggests stars.') : null,
  }[phase]
  const percent =
    phase === 'sending'
      ? (state?.percent ?? 0)
      : phase === 'preparing' && !stopped
        ? Math.floor((100 * (most - waiting)) / Math.max(most, 1))
        : null

  const looks: Record<Phase, { text?: string; unit: string; sign: ProgressSign }> = {
    sending: {
      text: formatNumber(left),
      unit: halt ? t('paused') : t('left'),
      // Without an answer of the server or space on it, something is wrong.
      sign: halt ? (halt.by === 'user' || halt.by === 'data' ? 'paused' : 'trouble') : 'running',
    },
    preparing: {
      text: formatNumber(waiting),
      unit: stopped ? t('waiting') : t('left'),
      sign: stopped ? 'trouble' : 'running',
    },
    failed: {
      text: formatNumber(failed.length),
      unit: t('not imported'),
      sign: 'trouble',
    },
    done: {
      text: formatNumber(added || known),
      unit: added ? t('imported') : t('already here'),
      sign: 'done',
    },
    // On a phone, the check mark leaves the room to the title.
    ready: { unit: t('Ready', undefined, 'photos'), sign: 'done' },
  }
  const { text, unit, sign } = looks[phase]

  const details = (close: () => void) => (
    <div className="space-y-3">
      <div className="space-y-1">
        <p className="text-subhead tabular-nums">{title}</p>
        {percent !== null ? (
          <ImportBar
            percent={percent}
            label={phase === 'sending' ? t('Uploaded photos') : t('Prepared photos')}
          />
        ) : null}
        {percent !== null && timeLeft ? (
          <p className="text-footnote font-semibold">
            {timeLeft[0].toUpperCase() + timeLeft.slice(1)}
          </p>
        ) : null}
        {note ? <p className="text-caption text-text-muted">{note}</p> : null}
        {phase === 'failed' ? (
          <>
            <p className="break-words text-footnote">{namesOf(failed)}</p>
            <p className="text-caption text-danger">{failed[0].reason}</p>
          </>
        ) : null}
      </div>
      {phase === 'sending' || phase === 'failed' ? (
        <div className="flex flex-wrap gap-2">
          {phase === 'failed' ? (
            <button
              type="button"
              onClick={() => retryImport(queryClient)}
              className="btn btn--secondary btn--compact"
            >
              {t('Try again')}
            </button>
          ) : null}
          {halt ? (
            <button
              type="button"
              onClick={resumeImport}
              className="btn btn--secondary btn--compact"
            >
              {t('Go on')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              close()
              showQueue(true)
            }}
            className={`btn btn--compact ${phase === 'failed' || halt ? 'btn--plain' : 'btn--secondary'}`}
          >
            {t('Show queue')}
          </button>
          {phase === 'failed' ? (
            <button
              type="button"
              onClick={() => {
                close()
                forgetImport()
              }}
              className="btn btn--plain btn--compact"
            >
              {t('Do not import')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )

  return createPortal(
    <>
      {/* Only what changes rarely. The number of each photo would never let anybody listen. */}
      <span role="status" className="sr-only">
        {sign === 'running' ? '' : title}
      </span>
      <ProgressButton
        percent={sign === 'done' ? 100 : (percent ?? 0)}
        sign={sign}
        text={text}
        unit={unit}
        label={[title, percent !== null && timeLeft].filter(Boolean).join(', ')}
        name={t('Import')}
        onOpenChange={setOpen}
      >
        {details}
      </ProgressButton>
    </>,
    slot
  )
}

/** Shows on every page how far the import is, and what did not arrive. */
export default function ImportStatus() {
  const queueOpen = useQueueOpen()
  // It is not open any more for the next login.
  useEffect(() => () => showQueue(false), [])
  return (
    <>
      <ImportRing queueOpen={queueOpen} />
      {queueOpen ? <ImportQueueDialog onClose={() => showQueue(false)} /> : null}
    </>
  )
}
