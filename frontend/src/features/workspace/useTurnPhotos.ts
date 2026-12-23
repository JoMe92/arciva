import { useCallback, useRef } from 'react'
import { countLabel } from '../hub/utils'

/** Few enough for a quick answer, so a long selection shows progress. */
const BATCH = 8

export type Turn = 1 | 3
type Step = { description: string; undo: () => void; redo: () => void }

/** Turns photos on the server, which also turns their crops in all projects. */
export function useTurnPhotos({
  turnBatch,
  onFinished,
  saveEdits,
  notify,
  pushStep,
}: {
  /** Returns the photos that were turned, and shows them. */
  turnBatch: (ids: string[], quarters: Turn) => Promise<string[]>
  onFinished: () => void
  /** Has to be finished before the server turns the edits. Returns false if it failed. */
  saveEdits?: (ids: string[]) => Promise<boolean>
  notify: (notice: { message: string; step?: Step }) => void
  pushStep?: (step: Step) => void
}) {
  // One turn after the other, so quick clicks add up.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  const pendingRef = useRef(0)
  /** Photos whose edits must not change right now. */
  const turningRef = useRef(new Set<string>())

  /** Runs a change of edits at once, or after the turns that were asked for before it. */
  const inOrder = useCallback((task: () => void | Promise<void>) => {
    if (!pendingRef.current) {
      const result = task()
      if (!result) return
      pendingRef.current += 1
      queueRef.current = result.finally(() => (pendingRef.current -= 1))
      return
    }
    pendingRef.current += 1
    queueRef.current = queueRef.current.then(task).finally(() => (pendingRef.current -= 1))
  }, [])

  const run = useCallback(
    async (ids: string[], quarters: Turn) => {
      const turned: string[] = []
      let reason = ''
      try {
        if (saveEdits && !(await saveEdits(ids))) {
          throw new Error('Their edits could not be saved.')
        }
        for (let start = 0; start < ids.length; start += BATCH) {
          if (ids.length > BATCH) {
            notify({ message: `Turning photos: ${start} of ${ids.length}…` })
          }
          turned.push(...(await turnBatch(ids.slice(start, start + BATCH), quarters)))
        }
      } catch (error) {
        console.error('Failed to turn photos', error)
        reason = error instanceof Error ? error.message : ''
      }
      onFinished()
      return { turned, reason }
    },
    [notify, onFinished, saveEdits, turnBatch]
  )

  const turn = useCallback(
    (ids: string[], quarters: Turn, count = ids.length) => {
      if (!ids.length) return
      let turned: string[] = []
      const enqueue = (list: () => string[], by: Turn, done: () => void) => {
        inOrder(async () => {
          const wanted = list()
          if (!wanted.length) return
          wanted.forEach((id) => turningRef.current.add(id))
          const result = await run(wanted, by)
          wanted.forEach((id) => turningRef.current.delete(id))
          turned = result.turned
          const missed = wanted.length - turned.length
          if (missed) {
            const message = `${countLabel(missed)} could not be turned. ${result.reason}`
            notify({ message: message.trim() })
          } else if (count > 1) {
            // A single photo shows itself what happened.
            done()
          }
        })
      }
      const step: Step = {
        description: 'Turn photos',
        undo: () =>
          enqueue(
            () => turned,
            quarters === 1 ? 3 : 1,
            () => notify({ message: `${countLabel(count)} turned back.` })
          ),
        redo: () => enqueue(() => turned, quarters, showDone),
      }
      const showDone = () => notify({ message: `${countLabel(count)} turned.`, step })
      pushStep?.(step)
      enqueue(() => ids, quarters, showDone)
    },
    [inOrder, notify, pushStep, run]
  )
  return { turn, turningRef, inOrder }
}
