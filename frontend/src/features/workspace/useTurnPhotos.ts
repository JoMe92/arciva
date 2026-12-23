import { useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { turnPhotos, type AssetDetail, type AssetListItem } from '../../shared/api/assets'
import { countLabel } from '../hub/utils'

/** Few enough for a quick answer, so a long selection shows progress. */
const BATCH = 8

type Step = { description: string; undo: () => void; redo: () => void }
type Turn = 1 | 3

/** Turns photos on the server, which also turns their crops in all projects. */
export function useTurnPhotos({
  projectId,
  saveEdits,
  onTurned,
  notify,
  pushStep,
}: {
  projectId: string | undefined
  /** Has to be finished before the server turns the edits. Returns false if it failed. */
  saveEdits: (ids: string[]) => Promise<boolean>
  onTurned: (items: AssetListItem[]) => void
  notify: (notice: { message: string; step?: Step }) => void
  pushStep: (step: Step) => void
}) {
  const queryClient = useQueryClient()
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
        if (!(await saveEdits(ids))) throw new Error('Their edits could not be saved.')
        for (let start = 0; start < ids.length; start += BATCH) {
          if (ids.length > BATCH) {
            notify({ message: `Turning photos: ${start} of ${ids.length}…` })
          }
          const items = await turnPhotos(projectId!, ids.slice(start, start + BATCH), quarters)
          for (const item of items) {
            turned.push(item.id)
            // The details would show the old picture until they are loaded again.
            queryClient.setQueryData<AssetDetail>(
              ['asset-detail', item.id, projectId],
              (old) =>
                old && {
                  ...old,
                  width: item.width,
                  height: item.height,
                  thumb_url: item.thumb_url,
                  preview_url: item.preview_url,
                  metadata_state: old.metadata_state && {
                    ...old.metadata_state,
                    edits: item.metadata_state?.edits ?? null,
                  },
                }
            )
          }
          onTurned(items)
        }
      } catch (error) {
        console.error('Failed to turn photos', error)
        reason = error instanceof Error ? error.message : ''
      }
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          /^(asset-detail|imagehub-|projects$)/.test(String(queryKey[0])),
      })
      return { turned, reason }
    },
    [notify, onTurned, projectId, queryClient, saveEdits]
  )

  const turn = useCallback(
    (ids: string[], quarters: Turn, count = ids.length) => {
      if (!projectId || !ids.length) return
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
      pushStep(step)
      enqueue(() => ids, quarters, showDone)
    },
    [inOrder, notify, projectId, pushStep, run]
  )
  return { turn, turningRef, inOrder }
}
