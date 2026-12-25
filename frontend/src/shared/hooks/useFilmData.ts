import { useCallback } from 'react'
import { changeFilmData, restoreFilmData, type FilmDataChange } from '../api/hub'

type Step = { description: string; undo: () => Promise<void>; redo: () => Promise<void> }

const photos = (count: number) => `${count} photo${count === 1 ? '' : 's'}`

/** Changes what is known about photos on film, and offers to undo it. */
export function useFilmData({
  refresh,
  notify,
  pushStep,
}: {
  /** Gets the photos that changed. */
  refresh: (ids: string[]) => Promise<unknown> | void
  notify: (notice: { message: string; step?: Step }) => void
  pushStep?: (step: Step) => void
}) {
  return useCallback(
    async (ids: string[], change: FilmDataChange) => {
      const changed = await changeFilmData(ids, change)
      if (!changed.length) {
        notify({ message: 'The photos had this film data already.' })
        return
      }
      const changedIds = new Set(changed.map((photo) => photo.asset_id))
      // The answer may have the other file of a pair as well, or only that one.
      const count = ids.filter((id) => changedIds.has(id)).length || changed.length
      const put = (undo: boolean, message: string) => async () => {
        try {
          await restoreFilmData(
            changed.map(({ asset_id, film, previous }) => ({
              asset_id,
              film: undo ? previous : film,
            }))
          )
          await refresh([...changedIds])
          notify({ message })
        } catch (error) {
          const reason = error instanceof Error ? error.message : ''
          notify({ message: `The film data could not be changed. ${reason}`.trim() })
        }
      }
      const step = {
        description: 'Change film data',
        undo: put(true, `Previous film data of ${photos(count)} restored.`),
        redo: put(false, `Film data of ${photos(count)} changed.`),
      }
      pushStep?.(step)
      await refresh([...changedIds])
      notify({ message: `Film data of ${photos(count)} changed.`, step })
    },
    [notify, pushStep, refresh]
  )
}
