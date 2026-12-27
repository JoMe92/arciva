import { useCallback } from 'react'
import { changePhotoDates, restorePhotoDates, type PhotoDatesChange } from '../api/hub'
import { t } from '../i18n'
import { countPhotos as photos } from '../countPhotos'

type Step = { description: string; undo: () => Promise<void>; redo: () => Promise<void> }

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
      const missed = undated
        ? ` ${t('{undated} without a date stayed the same.', { undated: photos(undated) })}`
        : ''
      if (!count) {
        notify({
          message: undated
            ? t('Nothing to move.{missed}', { missed })
            : t('The dates were right already.'),
        })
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
          notify({
            message: t('The dates could not be changed. {reason}', { reason }).trim(),
            failed: true,
          })
        }
      }
      const step = {
        description: t('Change capture date'),
        undo: put(true, t('Previous date of {count} restored.', { count: photos(count) })),
        redo: put(false, t('Date of {count} changed.', { count: photos(count) })),
      }
      pushStep?.(step)
      await refresh([...changedIds])
      notify({
        message: t('Date of {count} changed.{missed}', { count: photos(count), missed }),
        step,
      })
    },
    [notify, pushStep, refresh]
  )
}
