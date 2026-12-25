import { useCallback } from 'react'
import { changePhotoTexts, restorePhotoTexts, type PhotoTextsChange } from '../api/hub'

type Step = { description: string; undo: () => Promise<void>; redo: () => Promise<void> }

const photos = (count: number) => `${count} photo${count === 1 ? '' : 's'}`

/** Changes title, caption, keywords and copyright, and offers to undo it. */
export function usePhotoTexts({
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
    async (ids: string[], change: PhotoTextsChange) => {
      const changed = await changePhotoTexts(ids, change)
      if (!changed.length) {
        notify({ message: 'The photos had these texts already.' })
        return
      }
      const changedIds = new Set(changed.map((photo) => photo.asset_id))
      // The answer may have the other file of a pair as well, or only that one.
      const count = ids.filter((id) => changedIds.has(id)).length || changed.length
      const put = (undo: boolean, message: string) => async () => {
        try {
          await restorePhotoTexts(
            changed.map(({ asset_id, texts, previous }) => ({
              asset_id,
              texts: undo ? previous : texts,
            }))
          )
          await refresh([...changedIds])
          notify({ message })
        } catch (error) {
          const reason = error instanceof Error ? error.message : ''
          notify({ message: `The texts could not be changed. ${reason}`.trim(), failed: true })
        }
      }
      const step = {
        description: 'Change texts',
        undo: put(true, `Previous texts of ${photos(count)} restored.`),
        redo: put(false, `Texts of ${photos(count)} changed.`),
      }
      pushStep?.(step)
      await refresh([...changedIds])
      notify({ message: `Texts of ${photos(count)} changed.`, step })
    },
    [notify, pushStep, refresh]
  )
}
