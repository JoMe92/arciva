import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  answerInGallery,
  changeGallery,
  deleteGalleryComment,
  finishComment,
  refreshGallery,
  removeFromGallery,
  reopenForVisitor,
  type GalleryDetail,
} from '../../shared/api/galleries'
import { t } from '../../shared/i18n'
import { optionsOf } from './ChangeGalleryDialog'

export const galleryKey = (id: string) => ['gallery', id]

/** Everything the owner can do with a gallery and what visitors said. */
export function useGalleryWork(gallery: GalleryDetail | undefined) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const id = gallery?.id ?? ''
  const reload = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: galleryKey(id) }),
      queryClient.invalidateQueries({ queryKey: ['galleries'] }),
      queryClient.invalidateQueries({ queryKey: ['project-feedback'] }),
    ])
  const work = useMutation({
    mutationFn: (order: () => Promise<unknown>) => order(),
    onMutate: () => setError(null),
    onError: (reason) => setError(reason.message),
    onSettled: reload,
  })
  const busy = work.isPending
  return {
    busy,
    error,
    reload,
    remove: (number: number) => {
      // Gone at once. If the server refuses, it comes back with the message.
      queryClient.setQueryData<GalleryDetail>(
        galleryKey(id),
        (now) => now && { ...now, photos: now.photos.filter((photo) => photo.number !== number) }
      )
      work.mutate(() => removeFromGallery(id, number))
    },
    refresh: () => work.mutate(() => refreshGallery(id)),
    setCover: (cover: number) =>
      gallery && work.mutate(() => changeGallery(id, { ...optionsOf(gallery), cover })),
    reopen: (visitor: number) => work.mutate(() => reopenForVisitor(id, visitor)),
    /** Fails with the reason, which stands below the field. */
    answer: async (number: number | null, text: string) => {
      await answerInGallery(id, number, text)
      await reload()
      return true
    },
    commentActions: (
      comment: { id: number; done: boolean; by_owner: boolean },
      allowDelete = true
    ) => (
      <div className="-mb-1 -ml-3 flex flex-wrap">
        {comment.by_owner ? null : (
          <button
            type="button"
            disabled={busy}
            onClick={() => work.mutate(() => finishComment(id, comment.id, !comment.done))}
            className="btn btn--plain btn--compact"
          >
            {comment.done ? t('Not done yet') : t('Mark as done')}
          </button>
        )}
        {allowDelete ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => work.mutate(() => deleteGalleryComment(id, comment.id))}
            className="btn btn--danger-plain btn--compact"
          >
            {t('Delete')}
          </button>
        ) : null}
      </div>
    ),
  }
}

export type GalleryWork = ReturnType<typeof useGalleryWork>
