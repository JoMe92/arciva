import { useCallback } from 'react'
import { changePhotoPlaces, restorePhotoPlaces, type PhotoPlacesChange } from '../api/hub'

type Step = { description: string; undo: () => Promise<void>; redo: () => Promise<void> }

const photos = (count: number) => `${count} photo${count === 1 ? '' : 's'}`

/** Changes where photos were taken, shows the result and offers to undo it. */
export function usePhotoPlaces({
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
    async (ids: string[], change: PhotoPlacesChange) => {
      const changed = await changePhotoPlaces(ids, change)
      const changedIds = new Set(changed.map((photo) => photo.asset_id))
      // The answer may have the other file of a pair as well, or only that one.
      const chosen = ids.filter((id) => changedIds.has(id)).length
      const count = chosen || changed.length
      if (!count) {
        // The dialog stays open, so that another time zone can be tried.
        if (change.track)
          throw new Error(
            'No photo fits. Check the time zone, or whether the photos have a place already.'
          )
        notify({ message: 'The places were right already.' })
        return
      }
      const put = (undo: boolean, message: string) => async () => {
        try {
          await restorePhotoPlaces(
            changed.map(({ asset_id, place, previous }) => ({
              asset_id,
              place: undo ? previous : place,
            }))
          )
          await refresh([...changedIds])
          notify({ message })
        } catch (error) {
          const reason = error instanceof Error ? error.message : ''
          notify({ message: `The places could not be changed. ${reason}`.trim(), failed: true })
        }
      }
      const step = {
        description: 'Change place',
        undo: put(true, `Previous place of ${photos(count)} restored.`),
        redo: put(false, `Place of ${photos(count)} changed.`),
      }
      pushStep?.(step)
      await refresh([...changedIds])
      const same = change.track ? ids.length - chosen : 0
      const missed = same > 0 && chosen ? ` ${photos(same)} stayed the same.` : ''
      notify({ message: `Place of ${photos(count)} changed.${missed}`, step })
    },
    [notify, pushStep, refresh]
  )
}
