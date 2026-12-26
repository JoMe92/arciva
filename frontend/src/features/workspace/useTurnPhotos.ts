import { useCallback, useRef } from 'react'
import { countLabel } from '../hub/utils'
import { findTurns, type Quarters } from '../../shared/api/hub'
import { t } from '../../shared/i18n'
import { formatNumber } from '../../shared/format'

/** Few enough for a quick answer, so a long selection shows progress. */
const BATCH = 8
/** Looking for the top of a photo takes up to a few seconds. */
const CHECK_BATCH = 4

export type Turn = 1 | 3
type Group = { ids: string[]; quarters: Quarters }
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
  turnBatch: (ids: string[], quarters: Quarters) => Promise<string[]>
  onFinished: () => void
  /** Has to be finished before the server turns the edits. Returns false if it failed. */
  saveEdits?: (ids: string[]) => Promise<boolean>
  notify: (notice: { message: string; failed?: boolean; step?: Step }) => void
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
    async (groups: Group[]) => {
      const turned: Group[] = []
      const ids = groups.flatMap((group) => group.ids)
      let started = 0
      let reason = ''
      try {
        if (saveEdits && !(await saveEdits(ids))) {
          throw new Error(t('Their edits could not be saved.'))
        }
        for (const { ids: list, quarters } of groups) {
          const group: Group = { ids: [], quarters }
          turned.push(group)
          for (let start = 0; start < list.length; start += BATCH) {
            if (ids.length > BATCH) {
              notify({
                message: t('Turning photos: {started} of {length}…', {
                  started,
                  length: ids.length,
                }),
              })
            }
            const batch = list.slice(start, start + BATCH)
            group.ids.push(...(await turnBatch(batch, quarters)))
            started += batch.length
          }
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

  /** Turns groups of photos as one step of the history. */
  const turnGroups = useCallback(
    (groups: Group[], count: number, announce: boolean) => {
      // What was turned last, so undo and redo both turn it the other way.
      let last = groups
      const enqueue = (list: () => Group[], done: () => void) => {
        inOrder(async () => {
          const wanted = list().filter((group) => group.ids.length)
          const ids = wanted.flatMap((group) => group.ids)
          if (!ids.length) return
          ids.forEach((id) => turningRef.current.add(id))
          const result = await run(wanted)
          ids.forEach((id) => turningRef.current.delete(id))
          last = result.turned
          const missed = ids.length - last.flatMap((group) => group.ids).length
          if (missed) {
            const message = t('{missed} could not be turned. {reason}', {
              missed: countLabel(missed),
              reason: result.reason,
            })
            notify({ message: message.trim(), failed: true })
          } else if (announce) {
            done()
          }
        })
      }
      const reversed = () =>
        last.map(({ ids, quarters }) => ({ ids, quarters: (4 - quarters) as Quarters }))
      const step: Step = {
        description: t('Turn photos'),
        undo: () =>
          enqueue(reversed, () =>
            notify({ message: t('{count} turned back.', { count: countLabel(count) }) })
          ),
        redo: () => enqueue(reversed, showDone),
      }
      const showDone = () =>
        notify({ message: t('{value} turned.', { value: countLabel(count) }), step })
      pushStep?.(step)
      enqueue(() => groups, showDone)
    },
    [inOrder, notify, pushStep, run]
  )

  const turn = useCallback(
    (ids: string[], quarters: Turn, count = ids.length) => {
      // A single photo shows itself what happened.
      if (ids.length) turnGroups([{ ids, quarters }], count, count > 1)
    },
    [turnGroups]
  )

  /** Turns the photos that are not upright. Each photo is the list of its files. */
  const turnUpright = useCallback(
    (photos: string[][]) => {
      const ids = photos.flat()
      if (!ids.length) return
      inOrder(async () => {
        const quartersOf = new Map<string, Quarters>()
        try {
          for (let start = 0; start < ids.length; start += CHECK_BATCH) {
            notify({
              message: t('Checking photos: {start} of {length}…', {
                start: formatNumber(start),
                length: formatNumber(ids.length),
              }),
            })
            const found = await findTurns(ids.slice(start, start + CHECK_BATCH))
            found.forEach((item) => quartersOf.set(item.asset_id, item.quarters))
          }
        } catch (error) {
          console.error('Failed to check photos', error)
          const reason = error instanceof Error ? error.message : ''
          notify({
            message: t('The photos could not be checked. {reason}', { reason }).trim(),
            failed: true,
          })
          return
        }
        if (!quartersOf.size) {
          notify({ message: t('No photo was found that needs to be turned.') })
          return
        }
        const groups = ([1, 2, 3] as const).map((quarters) => ({
          ids: ids.filter((id) => quartersOf.get(id) === quarters),
          quarters,
        }))
        const count = photos.filter((files) => files.some((id) => quartersOf.has(id))).length
        turnGroups(groups, count, true)
      })
    },
    [inOrder, notify, turnGroups]
  )
  return { turn, turnUpright, turningRef, inOrder }
}
