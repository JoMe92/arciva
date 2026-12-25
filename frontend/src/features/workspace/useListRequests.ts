import { useCallback, useRef } from 'react'

type Load = (focusNewest: boolean, signal: AbortSignal) => Promise<void>

type Running = {
  stop: AbortController
  done: Promise<void>
  /** Asked for meanwhile. The running answer may be older than what the asker changed. */
  next?: { focusNewest: boolean; done: Promise<void> }
}

/**
 * Loads the list of a project with one request at a time.
 *
 * Several parts of the page ask for a new list, some of them at the same moment. In a large
 * project each answer takes the server seconds, so all of them share the one that follows.
 */
export function useListRequests(load: Load) {
  const runningRef = useRef<Running | null>(null)

  const refresh = useCallback(
    (focusNewest: boolean = false): Promise<void> => {
      const start = (focus: () => boolean): Promise<void> => {
        const stop = new AbortController()
        const running: Running = { stop, done: Promise.resolve() }
        runningRef.current = running
        running.done = load(focus(), stop.signal).finally(() => {
          if (runningRef.current === running) runningRef.current = null
        })
        return running.done
      }
      const running = runningRef.current
      if (!running) return start(() => focusNewest)
      if (running.next) {
        running.next.focusNewest ||= focusNewest
        return running.next.done
      }
      const next = { focusNewest, done: Promise.resolve() }
      next.done = running.done.then(() =>
        running.stop.signal.aborted ? undefined : start(() => next.focusNewest)
      )
      running.next = next
      return next.done
    },
    [load]
  )

  const stop = useCallback(() => {
    runningRef.current?.stop.abort()
    runningRef.current = null
  }, [])

  return { refresh, stop }
}
