import { useCallback } from 'react'
import { changePhotoTexts, restorePhotoTexts, type PhotoTextsChange } from '../api/hub'
import { t } from '../i18n'
import { countPhotos as photos } from '../countPhotos'

type Step = { description: string; undo: () => Promise<void>; redo: () => Promise<void> }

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
        notify({ message: t('The photos had these texts already.') })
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
          notify({
            message: t('The texts could not be changed. {reason}', { reason }).trim(),
            failed: true,
          })
        }
      }
      const step = {
        description: t('Change texts'),
        undo: put(true, t('Previous texts of {count} restored.', { count: photos(count) })),
        redo: put(false, t('Texts of {count} changed.', { count: photos(count) })),
      }
      pushStep?.(step)
      await refresh([...changedIds])
      notify({ message: t('Texts of {count} changed.', { count: photos(count) }), step })
    },
    [notify, pushStep, refresh]
  )
}
