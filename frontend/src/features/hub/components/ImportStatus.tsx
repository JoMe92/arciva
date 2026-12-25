import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { forgetImport, resumeImport, retryImport, useImport } from '../importPhotos'
import { haltText, showQueue, useQueueOpen, useServerState } from '../importProgress'
import { useHomeWaiting } from '../../../shared/hooks/useHomeWaiting'
import { useProgressSlot } from '../progressSlot'
import { useTimeLeft } from '../timeLeft'
import { countLabel } from '../utils'
import AnalysisStatus from '../../ai/AnalysisStatus'
import { expectChanges } from '../../../shared/hooks/useChanges'
import { AI_KEY, useAi } from '../../ai/useAi'
import ImportBar from './ImportBar'
import ImportQueueDialog from './ImportQueueDialog'
import ProgressButton from './ProgressButton'

const SHOWN_NAMES = 3
const READY_VISIBLE_MS = 8000
/** Long enough to read that the page has to stay open. */
const INTRO_MS = 7000

type Phase = 'sending' | 'preparing' | 'failed' | 'broken' | 'done' | 'ready'

const SEEN_KEY = 'arciva:seen-broken-photos'
const readSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')
  } catch {
    return []
  }
}

/** Says when the memory card is not needed any more. */
function HomeNote() {
  const { ids, connected, there, updatedAt, refetch } = useHomeWaiting({ soon: true })
  // An answer from before the import knows nothing about its photos.
  const [since] = useState(Date.now)
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    let left = false
    void refetch({ cancelRefetch: true }).then(({ isSuccess, isRefetchError }) => {
      if (!left && isSuccess && !isRefetchError) setAsked(true)
    })
    return () => {
      left = true
    }
  }, [refetch])
  if (!connected || !(asked || updatedAt > since)) return null
  if (!ids.size)
    return <p className="text-xs font-medium">All photos are at home. You can erase the card.</p>
  return (
    <p className="text-xs font-medium">
      {countLabel(ids.size)} on the way home. Keep the memory card until then.
      {there ? '' : ' The storage at home is not connected at the moment.'}
    </p>
  )
}

function ImportCard() {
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
    const timer = setTimeout(() => setReady(false), READY_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [queryClient, ready])

  const [round, setRound] = useState(0)
  if (state && state.round !== round) setRound(state.round)
  const slot = useProgressSlot()
  const ai = useAi().data
  const analyzing = ai?.enabled && !ai.problem ? ai.waiting : 0
  /** What the user chose for a phase, or nothing yet. */
  const [chosen, setChosen] = useState<{ view: string; open: boolean } | null>(null)
  const [introduced, setIntroduced] = useState(0)
  useEffect(() => {
    if (!uploading) return
    const timer = setTimeout(() => setIntroduced(round), INTRO_MS)
    return () => clearTimeout(timer)
  }, [round, uploading])

  // Stays until it is closed, also after a reload: the only other copy of the photo may
  // be on a memory card that is erased next.
  const [seen, setSeen] = useState(readSeen)
  const broken = (server?.broken ?? []).filter(({ asset_id }) => !seen.includes(asset_id))
  const closeBroken = () => {
    const next = (server?.broken ?? []).map(({ asset_id }) => asset_id)
    localStorage.setItem(SEEN_KEY, JSON.stringify(next))
    setSeen(next)
  }

  const failed = state?.failed ?? []
  const phase: Phase | null = uploading
    ? 'sending'
    : failed.length
      ? 'failed'
      : waiting
        ? 'preparing'
        : broken.length
          ? 'broken'
          : state
            ? 'done'
            : ready
              ? 'ready'
              : null
  const { total = 0, done = 0, known = 0 } = state ?? {}
  const halt = phase === 'sending' ? (state?.halt ?? null) : null
  const left = total - done - failed.length
  const timeLeft = useTimeLeft(
    (phase === 'sending' && !halt) || phase === 'preparing' ? `${phase} ${round}` : null,
    // Bytes, as one percent of a large import can take many minutes.
    phase === 'sending' ? (state?.bytesLeft ?? 0) : waiting,
    dataUpdatedAt
  )
  // One ring is enough: the photos come first, then what the AI finds in them.
  const analysis =
    phase === 'sending' || phase === 'preparing' ? null : <AnalysisStatus waiting={analyzing} />
  if (!phase) return analysis

  const isAway = server !== undefined && server.originals !== 'connected'
  const stopped = phase === 'preparing' && (server?.running === false || isAway)
  const inHeader = slot !== null && (phase === 'sending' || phase === 'preparing')
  // Comes back in the next phase or when more photos are added.
  const view = `${phase} ${round} ${halt?.by ?? ''}`
  const open =
    chosen?.view === view
      ? chosen.open
      : !inHeader ||
        stopped ||
        (halt !== null && halt.by !== 'user') ||
        (phase === 'sending' && introduced !== round)
  if (!open && !inHeader) return null
  const elsewhere = !uploading && (server?.uploading ?? 0) > 0
  const title = {
    sending: halt
      ? `Import paused, ${left.toLocaleString('en')} left`
      : `Importing ${Math.min(done + failed.length + 1, total).toLocaleString('en')} of ${total.toLocaleString('en')}`,
    failed: `${countLabel(failed.length)} not imported`,
    preparing: stopped
      ? `${countLabel(waiting)} waiting`
      : `Preparing photos, ${waiting.toLocaleString('en')} left`,
    broken: `${countLabel(broken.length)} damaged`,
    done: `${countLabel(done)} imported`,
    ready: 'All photos are ready',
  }[phase]
  const knownNote = known
    ? known === done
      ? `${known === 1 ? 'It was' : 'All were'} already in your library`
      : `${known} of them ${known === 1 ? 'was' : 'were'} already in your library`
    : null
  const note = {
    sending: halt ? haltText(halt) : 'Keep this page open until all photos are uploaded.',
    failed: null,
    preparing: stopped
      ? isAway
        ? 'The storage with the originals is not connected. Your photos are safe and continue once it is back.'
        : 'The server is not processing photos at the moment. They are safe and continue once it runs again.'
      : elsewhere
        ? 'Another window or device is still uploading. Keep it open there.'
        : 'Everything is uploaded. The photos appear one after another, and you can close this page.',
    broken: `Keep the original${broken.length === 1 ? '' : 's'} on the memory card or computer, and import ${broken.length === 1 ? 'it' : 'them'} again. All other photos are ready.`,
    done: knownNote,
    ready: analyzing ? 'The AI now describes them and suggests stars.' : null,
  }[phase]
  const percent =
    phase === 'sending'
      ? (state?.percent ?? 0)
      : phase === 'preparing' && !stopped
        ? Math.floor((100 * (most - waiting)) / Math.max(most, 1))
        : null
  const named = phase === 'broken' ? broken : failed
  const names = named.slice(0, SHOWN_NAMES).map(({ name }) => name)

  const card = open ? (
    <div
      role="status"
      aria-label="Import"
      className={`beside-agent fixed inset-x-3 z-[60] mx-auto max-w-sm rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] py-1 pl-4 pr-1 text-sm text-[var(--text,#1F1E1B)] shadow-xl lg:inset-x-auto lg:right-3 lg:w-80 ${
        slot
          ? 'top-[calc(var(--safe-top)+4rem)] lg:top-[4.5rem]'
          : 'bottom-24 short:bottom-16 lg:bottom-6'
      }`}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 py-1">
          <p className="font-semibold">{title}</p>
          {percent !== null ? (
            <ImportBar
              percent={percent}
              label={phase === 'sending' ? 'Uploaded photos' : 'Prepared photos'}
            />
          ) : null}
          {percent !== null && timeLeft ? (
            <p className="text-xs font-medium">{timeLeft[0].toUpperCase() + timeLeft.slice(1)}</p>
          ) : null}
          {note ? <p className="text-xs text-[var(--text-muted,#6B645B)]">{note}</p> : null}
          {phase === 'done' ? <HomeNote key={round} /> : null}
        </div>
        <button
          type="button"
          aria-label={phase === 'sending' || phase === 'preparing' ? 'Hide import' : 'Close import'}
          onClick={() => {
            if (phase === 'broken') closeBroken()
            else if (phase === 'failed' || phase === 'done') forgetImport()
            else setChosen({ view, open: false })
          }}
          className="h-11 w-11 flex-shrink-0 text-lg"
        >
          ×
        </button>
      </div>
      {phase === 'sending' || phase === 'failed' ? (
        <div className="-ml-3 flex flex-wrap">
          <button
            type="button"
            onClick={() => showQueue(true)}
            className="btn btn--plain btn--compact"
          >
            Show queue
          </button>
          {halt ? (
            <button type="button" onClick={resumeImport} className="btn btn--plain btn--compact">
              Go on
            </button>
          ) : null}
        </div>
      ) : null}
      {phase === 'failed' || phase === 'broken' ? (
        <p className="break-words pb-1 pr-3 text-xs font-semibold">
          {names.join(', ')}
          {named.length > SHOWN_NAMES ? ` and ${named.length - SHOWN_NAMES} more` : ''}
        </p>
      ) : null}
      {phase === 'failed' ? (
        <div className="pb-1 pr-3">
          <p className="mt-1 text-xs text-[var(--danger,#C73A37)]">{failed[0].reason}</p>
          <button
            type="button"
            onClick={() => retryImport(queryClient)}
            className="mt-2 h-11 w-full rounded-full bg-[var(--primary,#A56A4A)] font-semibold text-[var(--primary-contrast,#FFFFFF)]"
          >
            Try again
          </button>
        </div>
      ) : null}
    </div>
  ) : null

  return (
    <>
      {inHeader
        ? createPortal(
            <ProgressButton
              percent={percent ?? 0}
              text={(phase === 'sending' ? left : waiting).toLocaleString('en')}
              unit={stopped ? ' waiting' : halt ? ' paused' : ' left'}
              label={[title, percent !== null && timeLeft].filter(Boolean).join(', ')}
              open={open}
              onClick={() => setChosen({ view, open: !open })}
            />,
            slot
          )
        : null}
      {analysis}
      {card}
    </>
  )
}

/** Shows on every page how far the import is, and what did not arrive. */
export default function ImportStatus() {
  const queueOpen = useQueueOpen()
  // It is not open any more for the next login.
  useEffect(() => () => showQueue(false), [])
  return (
    <>
      <ImportCard />
      {queueOpen ? <ImportQueueDialog onClose={() => showQueue(false)} /> : null}
    </>
  )
}
