import type { GalleryComment } from '../../shared/api/galleries'
import { t } from '../../shared/i18n'

/** For the list of comments, which visitors have too. */
export const forOwner = (comment: GalleryComment) => ({
  ...comment,
  mine: comment.by_owner,
  name:
    comment.earlier && !comment.by_owner
      ? t('{name}, with the old link', { name: comment.name || t('A visitor') })
      : comment.name,
})

/** Above the field for an answer, which would not make sense to visitors. */
export const EarlierComments = ({ comments }: { comments: GalleryComment[] }) =>
  comments.some(({ earlier }) => earlier) ? (
    <p className="field-hint">
      {t(
        'Comments from before the gallery was put on the internet are only here for you. Visitors do not see them with the new link.'
      )}
    </p>
  ) : null
