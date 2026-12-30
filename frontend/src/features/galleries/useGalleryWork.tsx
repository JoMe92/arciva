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
  type GalleryComment,
  type GalleryDetail,
} from '../../shared/api/galleries'
import { t } from '../../shared/i18n'
import { CommentActions } from '../../visitor/CommentActions'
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
  const deleteComment = async (comment: number) => {
    // Wait for the reload. The gallery already shows failures through work.error.
    await work.mutateAsync(() => deleteGalleryComment(id, comment)).catch(() => undefined)
  }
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
      comment: Pick<GalleryComment, 'id' | 'done' | 'by_owner' | 'shape'>,
      allowDelete = true
    ) => (
      <CommentActions
        comment={comment}
        label={t('Delete…')}
        busy={busy}
        onDelete={allowDelete ? () => deleteComment(comment.id) : undefined}
      >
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
      </CommentActions>
    ),
  }
}

export type GalleryWork = ReturnType<typeof useGalleryWork>
