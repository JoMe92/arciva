import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { QuickFixState } from '../quickFixState'
import type { Position, Stroke } from './types'
import { t } from '../../../shared/i18n'

/** What is worked on: something painted, what was tapped, or the whole photo. */
export type WorkPlace = { stroke: Stroke } | { point: Position } | 'photo'
/** What the photo shows while it is waiting. */
export type Shown = {
  /** What happens, such as "Removing the object…". */
  title: string
  place: WorkPlace
}
type Entry = {
  id: number
  shown: Shown | null
  /** When it began, or null while it waits for the one before. */
  since: number | null
  /** How much of a model is loaded, from 0 to 1. */
  loaded: number | null
}
export type Work = Shown & Pick<Entry, 'id' | 'since' | 'loaded'>
export type Failure = {
  message: string
  /** Where it was tried, if the photo showed that. */
  place: WorkPlace | null
  /** The same once more, if that can help. */
  again: (() => void) | null
}

/** There is nothing to work on, which is no fault. The message says what to do instead. */
export class NothingFound extends Error {}

type Change = (prev: QuickFixState) => QuickFixState
export type Job = (tools: {
  /** Has to be asked before anything but the result is changed. */
  signal: AbortSignal
  report: (loaded: number | null) => void
}) => Promise<Change | null>

/** The result, or an error as soon as nobody wants it any more. */
function unlessEnded<T>(result: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true })
    result.then(resolve, reject)
  })
}

/**
 * What takes a while at a photo. One runs after another, and none is applied once it was
 * cancelled or another photo is open.
 */
export function useEditWork(
  assetId: string | null,
  onChange: (updater: Change, description?: string) => unknown
) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [failure, setFailure] = useState<Failure | null>(null)
  const [outcome, setOutcome] = useState<'done' | 'cancelled' | null>(null)
  const controls = useRef(new Map<number, AbortController>())
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const lastId = useRef(0)
  const latest = useRef(onChange)
  useLayoutEffect(() => {
    latest.current = onChange
  })

  const end = useCallback((id: number) => {
    controls.current.get(id)?.abort()
    controls.current.delete(id)
    setEntries((all) => all.filter((entry) => entry.id !== id))
  }, [])

  useEffect(() => {
    const open = controls.current
    return () => {
      for (const id of [...open.keys()]) end(id)
      setFailure(null)
      setOutcome(null)
    }
  }, [assetId, end])

  const work = useCallback((job: Job, description: string, shown: Shown | null = null) => {
    const start = () => {
      const id = ++lastId.current
      const control = new AbortController()
      const { signal } = control
      controls.current.set(id, control)
      const change = (values: Partial<Entry>) =>
        setEntries((all) => all.map((entry) => (entry.id === id ? { ...entry, ...values } : entry)))
      const leaveList = () => {
        controls.current.delete(id)
        setEntries((all) => all.filter((entry) => entry.id !== id))
      }
      setEntries((all) => [...all, { id, shown, since: null, loaded: null }])
      setFailure(null)
      setOutcome(null)
      const run = queue.current.then(async () => {
        if (signal.aborted) return
        change({ since: Date.now() })
        try {
          const result = await unlessEnded(
            job({ signal, report: (loaded) => change({ loaded }) }),
            signal
          )
          if (result) latest.current(result, description)
          setOutcome('done')
          // From here on, there is nothing left to cancel.
          leaveList()
          // The next job needs the state with this change.
          await new Promise((done) => setTimeout(done, 30))
        } catch (reason) {
          if (signal.aborted) return
          const place = shown?.place ?? null
          if (reason instanceof NothingFound)
            return setFailure({ message: reason.message, place, again: null })
          console.error(`${description} failed`, reason)
          // The server lacks something and says what.
          const isKnown = (reason as { status?: number }).status === 503 && reason instanceof Error
          const message = isKnown
            ? reason.message
            : place
              ? // A button below it says the rest, and there is little room on a phone.
                t('{description} did not work.', { description })
              : t('{description} did not work. Please try again.', { description })
          setFailure({ message, place, again: start })
        } finally {
          leaveList()
        }
      })
      queue.current = run
    }
    start()
  }, [])

  /** Ends the one that the photo shows. Nothing of it stays. */
  const cancel = useCallback(() => {
    const [first] = entries
    if (!first) return
    end(first.id)
    setOutcome('cancelled')
  }, [end, entries])
  const forgetFailure = useCallback(() => setFailure(null), [])

  return useMemo(
    () => ({
      /** The first one runs, the others wait for it. */
      works: entries.flatMap(({ shown, ...entry }): Work[] =>
        shown ? [{ ...entry, ...shown }] : []
      ),
      working: entries.length > 0,
      failure,
      outcome,
      work,
      cancel,
      forgetFailure,
    }),
    [cancel, entries, failure, forgetFailure, outcome, work]
  )
}
