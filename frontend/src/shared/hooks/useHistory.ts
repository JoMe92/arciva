import { useCallback, useRef, useState } from 'react'

export type HistoryItem<T> = {
  /** What was done, for example "4 stars on DSC_1036.jpg". */
  description: string
  undo: () => T | void
  redo: () => T | void
}

export type HistoryState<T> = {
  past: HistoryItem<T>[]
  future: HistoryItem<T>[]
}

/** `onStep` hears about a step before it runs, so that the step can report a failure. */
export function useHistory<T>() {
  const [history, setHistory] = useState<HistoryState<T>>({ past: [], future: [] })
  // Steps have effects, so they must not run inside a state update, which React may repeat.
  const latest = useRef(history)
  const change = useCallback((next: HistoryState<T>) => {
    latest.current = next
    setHistory(next)
  }, [])

  const push = useCallback(
    (item: HistoryItem<T>) => change({ past: [...latest.current.past, item], future: [] }),
    [change]
  )

  /** A delayed refusal can arrive after this item has moved to either stack. */
  const discard = useCallback(
    (item: HistoryItem<T>) => {
      const { past, future } = latest.current
      change({
        past: past.filter((other) => other !== item),
        future: future.filter((other) => other !== item),
      })
    },
    [change]
  )

  const undo = useCallback(
    (onStep?: (item: HistoryItem<T>) => void) => {
      const { past, future } = latest.current
      const item = past.at(-1)
      if (!item) return
      change({ past: past.slice(0, -1), future: [item, ...future] })
      onStep?.(item)
      item.undo()
    },
    [change]
  )

  const redo = useCallback(
    (onStep?: (item: HistoryItem<T>) => void) => {
      const { past, future } = latest.current
      const [item, ...others] = future
      if (!item) return
      change({ past: [...past, item], future: others })
      onStep?.(item)
      item.redo()
    },
    [change]
  )

  const clear = useCallback(() => change({ past: [], future: [] }), [change])

  return {
    push,
    discard,
    undo,
    redo,
    /** The step that undo would take back. */
    last: history.past.at(-1),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    clear,
  }
}
