import { useEffect, useRef } from 'react'

/** What the server says about photos that changed since the last question. */
export type PhotoChanges = {
  /** For the next question. */
  until: string
  /** False if there are too many changes to name them. */
  complete: boolean
  /** Photos that are being imported. */
  processing: number
  /** RAW photos that are still shown with the picture of the camera. */
  developing: number
}

export type AboutChanges = {
  /** When the question was asked, on the clock of `performance`. */
  askedAt: number
  /** The import has just ended. */
  finished: boolean
}

const BUSY_MS = 3_000
/** Imports of other devices also bring new photos. */
const IDLE_MS = 30_000
const SOON_MS = 1_000

const sleeping = new Set<() => void>()

/** Asks soon, because something was sent to the server that changes photos. */
export const expectChanges = () => sleeping.forEach((wake) => wake())

/**
 * Asks for changed photos as long as the page is visible, more often during an import.
 *
 * `apply` returns false if it could not use the answer, which then comes again.
 */
export function useChanges<T extends PhotoChanges>(
  ask: ((since: string | undefined, signal: AbortSignal) => Promise<T>) | null,
  apply: (answer: T, about: AboutChanges) => boolean | Promise<boolean>,
  busy = false
) {
  const applyRef = useRef(apply)
  const busyRef = useRef(busy)
  useEffect(() => {
    applyRef.current = apply
    busyRef.current = busy
    if (busy) expectChanges()
  }, [apply, busy])

  useEffect(() => {
    if (!ask) return
    let since: string | undefined
    let wasWorking = false
    let asking = false
    let expected = false
    const stop = new AbortController()
    let timer: number | undefined
    let dueAt = Infinity

    const plan = (delay: number) => {
      window.clearTimeout(timer)
      dueAt = performance.now() + delay
      timer = window.setTimeout(() => void check(), delay)
    }
    const check = async () => {
      if (document.hidden) return
      asking = true
      expected = false
      let working = wasWorking
      try {
        const askedAt = performance.now()
        const answer = await ask(since, stop.signal)
        if (stop.signal.aborted) return
        working = answer.processing + answer.developing > 0
        const about = { askedAt, finished: wasWorking && !working }
        if (await applyRef.current(answer, about)) {
          since = answer.until
          wasWorking = working
        } else working = true
      } catch (error) {
        // The next question brings the same changes.
        if (!stop.signal.aborted) console.error(error)
      } finally {
        asking = false
      }
      if (stop.signal.aborted) return
      plan(expected ? SOON_MS : working || busyRef.current ? BUSY_MS : IDLE_MS)
    }
    const wake = () => {
      if (asking) expected = true
      else if (dueAt - performance.now() > SOON_MS) plan(SOON_MS)
    }
    const look = () => {
      if (!document.hidden && !asking) plan(0)
    }

    plan(0)
    sleeping.add(wake)
    document.addEventListener('visibilitychange', look)
    return () => {
      stop.abort()
      window.clearTimeout(timer)
      sleeping.delete(wake)
      document.removeEventListener('visibilitychange', look)
    }
  }, [ask])
}
