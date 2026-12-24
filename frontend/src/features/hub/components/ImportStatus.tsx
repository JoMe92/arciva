import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchProcessingState } from '../../../shared/api/processing'
import { forgetImport, retryImport, useImport } from '../importPhotos'
import { countLabel } from '../utils'

const SHOWN_NAMES = 3
const CHECK_MS = 3000
const READY_VISIBLE_MS = 8000

type Phase = 'sending' | 'preparing' | 'failed' | 'broken' | 'done' | 'ready'

const SEEN_KEY = 'arciva:seen-broken-photos'
const readSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')
  } catch {
    return []
  }
}

/** Shows on every page how far the import is, and what did not arrive. */
export default function ImportStatus() {
  const queryClient = useQueryClient()
  const state = useImport()
  const uploading = state?.running ?? false
  const { data: server, refetch } = useQuery({
    queryKey: ['processing-state'],
    queryFn: fetchProcessingState,
    refetchInterval: (query) => (state || query.state.data?.waiting ? CHECK_MS : false),
  })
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
      predicate: ({ queryKey }) => /^(imagehub-|projects$)/.test(String(queryKey[0])),
    })
    const timer = setTimeout(() => setReady(false), READY_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [queryClient, ready])

  const [round, setRound] = useState(0)
  if (state && state.round !== round) setRound(state.round)
  const [hidden, setHidden] = useState('')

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
  // Comes back in the next phase or when more photos are added.
  const view = `${phase} ${round}`
  if (!phase || hidden === view) return null

  const { total = 0, done = 0, known = 0 } = state ?? {}
  const isAway = server !== undefined && server.originals !== 'connected'
  const stopped = phase === 'preparing' && (server?.running === false || isAway)
  const title = {
    sending: `Importing ${Math.min(done + failed.length + 1, total)} of ${total}`,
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
    sending: 'Keep this page open until all photos are uploaded.',
    failed: null,
    preparing: stopped
      ? isAway
        ? 'The storage with the originals is not connected. Your photos are safe and continue once it is back.'
        : 'The server is not processing photos at the moment. They are safe and continue once it runs again.'
      : 'Everything is uploaded. The photos appear one after another, and you can close this page.',
    broken: `Keep the original${broken.length === 1 ? '' : 's'} on the memory card or computer, and import ${broken.length === 1 ? 'it' : 'them'} again. All other photos are ready.`,
    done: knownNote,
    ready: null,
  }[phase]
  const percent =
    phase === 'sending'
      ? (state?.percent ?? 0)
      : phase === 'preparing' && !stopped
        ? Math.floor((100 * (most - waiting)) / Math.max(most, 1))
        : null
  const named = phase === 'broken' ? broken : failed
  const names = named.slice(0, SHOWN_NAMES).map(({ name }) => name)

  return (
    <div
      role="status"
      aria-label="Import"
      className="beside-agent fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-sm rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] py-1 pl-4 pr-1 text-sm text-[var(--text,#1F1E1B)] shadow-xl short:bottom-16 lg:inset-x-auto lg:bottom-6 lg:right-3 lg:w-80"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 py-1">
          <p className="font-semibold">{title}</p>
          {percent !== null ? (
            <div
              role="progressbar"
              aria-label={phase === 'sending' ? 'Uploaded photos' : 'Prepared photos'}
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="my-1 h-1.5 overflow-hidden rounded-full bg-[var(--sand-100,#F3EBDD)]"
            >
              <div
                className="h-full rounded-full bg-[var(--primary,#A56A4A)] transition-[width]"
                style={{ width: `${percent}%` }}
              />
            </div>
          ) : null}
          {note ? <p className="text-xs text-[var(--text-muted,#6B645B)]">{note}</p> : null}
        </div>
        <button
          type="button"
          aria-label={phase === 'sending' || phase === 'preparing' ? 'Hide import' : 'Close import'}
          onClick={() => {
            if (phase === 'broken') closeBroken()
            else if (phase === 'failed' || phase === 'done') forgetImport()
            else setHidden(view)
          }}
          className="h-11 w-11 flex-shrink-0 text-lg"
        >
          ×
        </button>
      </div>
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
  )
}
