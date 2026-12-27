import { useCallback } from 'react'
import { changePhotoKind, type KindBefore, type PhotoKind } from '../api/photoKind'
import { countPhotos as photos } from '../countPhotos'
import { t } from '../i18n'
import { kindLabelOf } from '../photoKinds'

type Step = { description: string; undo: () => Promise<void>; redo: () => Promise<void> }

/** Says what photos of a phone show, and offers to undo it. Rejects if that failed. */
export function usePhotoKind({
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
    async (ids: string[], kind: PhotoKind | null, count = ids.length) => {
      let before: Record<string, KindBefore> = {}
      const change = async () => {
        before = (await changePhotoKind(ids, kind)).before
        await refresh(ids)
      }
      const restore = async () => {
        const groups = new Map<string, { was: KindBefore; ids: string[] }>()
        for (const [id, was] of Object.entries(before)) {
          // The rules and the model find it out again. The AI would have to be asked again.
          const said = was.by === 'user' || was.by === 'ai'
          const key = said ? `${was.by} ${was.kind}` : ''
          const group = groups.get(key) ?? {
            was: said ? was : { kind: null, by: null },
            ids: [],
          }
          group.ids.push(id)
          groups.set(key, group)
        }
        for (const { was, ids: group } of groups.values())
          await (was.by === 'ai' || was.by === 'user'
            ? changePhotoKind(group, was.kind, was.by)
            : changePhotoKind(group, null))
        await refresh(ids)
      }
      const attempt = async (action: () => Promise<void>, message: string) => {
        try {
          await action()
          notify({ message })
        } catch (error) {
          const reason = error instanceof Error ? error.message : ''
          notify({
            message: t('The photos could not be changed. {reason}', { reason }).trim(),
            failed: true,
          })
        }
      }
      const done = kind
        ? t('{count} changed to “{kind}”.', { count: photos(count), kind: kindLabelOf(kind) })
        : t('Arciva found out again what {count} show.', { count: photos(count) })
      await change()
      const step: Step = {
        description: t('Kind of photo'),
        undo: () => attempt(restore, t('The kinds are as before.')),
        redo: () => attempt(change, done),
      }
      notify({ message: done, step })
      pushStep?.(step)
    },
    [notify, pushStep, refresh]
  )
}
