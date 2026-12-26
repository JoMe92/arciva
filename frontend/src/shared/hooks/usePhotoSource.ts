import { useCallback } from 'react'
import { changePhotoSource, type PhotoSource } from '../api/photoSource'
import { countPhotos as photos } from '../countPhotos'
import { t } from '../i18n'

type Step = { description: string; undo: () => Promise<void>; redo: () => Promise<void> }

/** Marks photos as those of a phone, or takes the mark away, and offers to undo it. */
export function usePhotoSource({
  refresh,
  notify,
  pushStep,
}: {
  refresh: (ids: string[]) => Promise<unknown> | void
  notify: (notice: { message: string; failed?: boolean; step?: Step }) => void
  pushStep?: (step: Step) => void
}) {
  return useCallback(
    /** `count` is less than the number of ids if RAW and JPEG count as one photo. */
    async (ids: string[], source: 'phone' | 'not-phone', count = ids.length) => {
      const attempt = async (action: () => Promise<unknown>, message: string, step?: Step) => {
        try {
          await action()
          await refresh(ids)
          notify({ message, step })
          return true
        } catch (error) {
          const reason = error instanceof Error ? error.message : ''
          notify({
            message: t('The photos could not be changed. {reason}', { reason }).trim(),
            failed: true,
          })
          return false
        }
      }
      let before: Record<string, PhotoSource> = {}
      const change = async () => {
        before = (await changePhotoSource(ids, source)).before
      }
      const restore = async () => {
        const groups = new Map<PhotoSource, string[]>()
        for (const [id, value] of Object.entries(before))
          groups.set(value, [...(groups.get(value) ?? []), id])
        for (const [value, group] of groups) await changePhotoSource(group, value)
      }
      const done =
        source === 'phone'
          ? t('{count} marked as from the phone.', { count: photos(count) })
          : t('{count} no longer marked as from the phone.', { count: photos(count) })
      const step: Step = {
        description: t('From the phone'),
        undo: async () => void (await attempt(restore, t('The marks are as before.'))),
        redo: async () => void (await attempt(change, done)),
      }
      if (await attempt(change, done, step)) pushStep?.(step)
    },
    [notify, pushStep, refresh]
  )
}
