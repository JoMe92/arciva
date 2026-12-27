import { useCallback } from 'react'
import { keepPhotos } from '../api/discard'
import { countPhotos as photos } from '../countPhotos'
import { t } from '../i18n'

type Step = { description: string; undo: () => Promise<void>; redo: () => Promise<void> }

/** Ends suggestions to delete photos of a phone, and offers to undo it. */
export function useKeepPhotos({
  show,
  refresh,
  notify,
  pushStep,
}: {
  /** Shows at once that nothing is suggested any more. Returns how to take that back. */
  show: (ids: string[]) => Promise<() => void> | (() => void)
  /** Loads what the server says, also after an error. */
  refresh: (ids: string[]) => Promise<unknown> | void
  notify: (notice: { message: string; failed?: boolean; step?: Step }) => void
  pushStep?: (step: Step) => void
}) {
  return useCallback(
    /** `count` is less than the number of ids if RAW and JPEG count as one photo. */
    async (ids: string[], count = ids.length) => {
      let changed: string[] = []
      const failed = (error: unknown) => {
        const reason = error instanceof Error ? error.message : ''
        notify({
          message: t('The photos could not be changed. {reason}', { reason }).trim(),
          failed: true,
        })
      }
      const done = t('{count} kept. The AI does not suggest to delete them any more.', {
        count: photos(count),
      })
      /** Whether it worked. */
      const keep = async () => {
        const showAgain = await show(ids)
        try {
          changed = (await keepPhotos(ids, true)).changed
          return true
        } catch (error) {
          // Without a connection, nothing can be loaded that would bring it back.
          showAgain()
          failed(error)
          return false
        } finally {
          void refresh(ids)
        }
      }
      const step: Step = {
        description: t('Keep photos'),
        undo: async () => {
          try {
            // Photos that were kept before stay so.
            if (changed.length) await keepPhotos(changed, false)
            notify({ message: t('The suggestions are back.') })
          } catch (error) {
            failed(error)
          }
          void refresh(ids)
        },
        redo: async () => {
          if (await keep()) notify({ message: done })
        },
      }
      if (!(await keep())) return
      notify({ message: done, step })
      pushStep?.(step)
    },
    [notify, pushStep, refresh, show]
  )
}
