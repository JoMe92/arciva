import { useCallback } from 'react'
import { changePhotoDates, restorePhotoDates, type PhotoDatesChange } from '../api/hub'

type Step = { description: string; undo: () => Promise<void>; redo: () => Promise<void> }

const photos = (count: number) => `${count} photo${count === 1 ? '' : 's'}`

/** Changes capture dates, shows the result and offers to undo it. */
export function usePhotoDates({
  refresh,
  notify,
  pushStep,
}: {
  /** Gets the photos that changed. */
  refresh: (ids: string[]) => Promise<unknown> | void
  notify: (notice: { message: string; failed?: boolean; step?: Step }) => void
  pushStep?: (step: Step) => void
}) {
  return useCallback(
    async (ids: string[], change: PhotoDatesChange) => {
      const changed = await changePhotoDates(ids, change)
      const changedIds = new Set(changed.map((photo) => photo.asset_id))
      // The answer may have the other file of a pair as well, or only that one.
      const chosen = ids.filter((id) => changedIds.has(id)).length
      const count = chosen || changed.length
      // Any other photo had this date before.
      const undated = change.shift_seconds === undefined ? 0 : ids.length - chosen
      const missed = undated ? ` ${photos(undated)} without a date stayed the same.` : ''
      if (!count) {
        notify({ message: undated ? `Nothing to move.${missed}` : 'The dates were right already.' })
        return
      }
      const put = (undo: boolean, message: string) => async () => {
        try {
          await restorePhotoDates(
            changed.map((photo) => ({
              asset_id: photo.asset_id,
              taken_at: undo ? photo.previous : photo.taken_at,
              chosen: undo ? photo.previous_chosen : photo.chosen,
            }))
          )
          await refresh([...changedIds])
          notify({ message })
        } catch (error) {
          const reason = error instanceof Error ? error.message : ''
          notify({ message: `The dates could not be changed. ${reason}`.trim(), failed: true })
        }
      }
      const step = {
        description: 'Change date',
        undo: put(true, `Previous date of ${photos(count)} restored.`),
        redo: put(false, `Date of ${photos(count)} changed.`),
      }
      pushStep?.(step)
      await refresh([...changedIds])
      notify({ message: `Date of ${photos(count)} changed.${missed}`, step })
    },
    [notify, pushStep, refresh]
  )
}
