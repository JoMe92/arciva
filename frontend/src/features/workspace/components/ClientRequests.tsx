import { useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { fetchGallery, type GalleryDetail } from '../../../shared/api/galleries'
import { t } from '../../../shared/i18n'
import { CommentIcon } from '../../../shared/icons/FeedbackIcons'
import { Shapes, type Placed } from '../../../visitor/Shapes'
import { Comments, Composer } from '../../../visitor/Talk'
import { EarlierComments, forOwner } from '../../galleries/EarlierComments'
import { galleryKey, useGalleryWork } from '../../galleries/useGalleryWork'
import { clientMark } from '../clientMarks'
import { CROP_DEFAULTS, GEOMETRY_DEFAULTS } from '../edits/crop'
import { createPhotoMap } from '../layers/photoMap'
import type { QuickFixState } from '../quickFixState'
import type { Photo } from '../types'
import { ChevronRightIcon } from './icons'
import { EyeIcon } from './QuickFixGroup'

type Discussion = {
  gallery: GalleryDetail
  number: number
  comments: ReturnType<typeof forOwner>[]
  labels: Map<number, string>
}

/** The gallery and photo number belong to the composer, even when two galleries share a name. */
function Thread({
  discussion: { gallery, number, comments, labels },
  active,
  activate,
}: {
  discussion: Discussion
  active: string | null
  activate: (key: string) => void
}) {
  const work = useGalleryWork(gallery)
  const frames = new Set(comments.filter((c) => c.frame).map((c) => c.id))
  const keyOf = (id: number) => `${gallery.id}/${id}`
  return (
    <section className="space-y-3">
      <h3 className="break-words text-body font-semibold">{gallery.title}</h3>
      <Comments
        comments={comments}
        active={comments.find((c) => keyOf(c.id) === active)?.id}
        labels={labels}
        onActivate={(id) => activate(keyOf(id))}
        actions={(comment) => (
          <>
            {comment.shape && !labels.has(comment.id) ? (
              <p className="field-hint">
                {frames.has(comment.id)
                  ? t('The marked place is outside the current crop.')
                  : t('This copy is too old to locate the mark.')}
              </p>
            ) : null}
            {work.commentActions(comment, false)}
          </>
        )}
      />
      {work.error ? (
        <p role="alert" className="field-error">
          {work.error}
        </p>
      ) : null}
      <EarlierComments comments={comments} />
      {gallery.published ? (
        <Composer
          label={t('Answer about this photo')}
          onSend={(text) => work.answer(number, text)}
          filled={false}
        />
      ) : null}
    </section>
  )
}

/** Kept above the tools so closing the discussion can leave the marks on the photo. */
export function useClientRequests(
  photo: Photo | null,
  edits: QuickFixState | null,
  ratio: number,
  reveal?: () => void
) {
  const [open, setOpen] = useState(false)
  const [show, setShow] = useState<boolean | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const feedback = photo?.feedback
  const ids = feedback?.galleries ?? []
  const queries = useQueries({
    queries: ids.map((id) => ({
      queryKey: galleryKey(id),
      queryFn: () => fetchGallery(id),
      enabled: open || Boolean(show),
      refetchInterval: open ? 15_000 : (false as const),
    })),
  })
  if (!photo || !feedback || !ids.length) return null

  const placed: Placed[] = []
  const threads: Discussion[] = []
  const current = createPhotoMap(
    edits?.crop ?? CROP_DEFAULTS,
    edits?.geometry ?? GEOMETRY_DEFAULTS,
    ratio
  )
  for (const { data: gallery } of queries) {
    if (!gallery) continue
    for (const { number, asset_id } of gallery.photos) {
      if (asset_id !== photo.id && !(photo.isStacked && asset_id === photo.pairedAssetId)) continue
      const comments = gallery.comments.filter((c) => c.number === number).map(forOwner)
      if (!comments.length) continue
      const labels = new Map<number, string>()
      for (const { id, frame, shape, done } of comments) {
        if (!shape || !frame) continue
        const mark = clientMark(shape, frame, current, ratio, photo.turn ?? 0)
        if (!mark) continue
        const label = String(placed.length + 1)
        placed.push({ ...mark, label, key: `${gallery.id}/${id}`, done })
        labels.set(id, label)
      }
      threads.push({ gallery, number, comments, labels })
    }
  }
  const activate = (key: string) => {
    reveal?.()
    setOpen(true)
    setShow(true)
    setActive(key)
  }
  const pending = queries.some((query) => query.isPending)
  const failed = queries.find((query) => query.error)
  const count = feedback.open_comments
  const toggle = show ? t('Hide marked places') : t('Show marked places')
  const panel = (
    <>
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-2">
        <button
          type="button"
          className="btn btn--plain min-w-0 flex-1 justify-start px-1"
          aria-expanded={open}
          onClick={() => {
            if (!open && show === null) setShow(true)
            setOpen(!open)
          }}
        >
          <ChevronRightIcon
            className={`h-4 w-4 shrink-0 ${open ? 'rotate-90' : ''}`}
            aria-hidden="true"
          />
          <CommentIcon className="h-4 w-4 shrink-0" />
          {count ? t('Open requests ({count})', { count }) : t('Client comments')}
        </button>
        {placed.length ? (
          <button
            type="button"
            className="icon-button"
            aria-label={toggle}
            title={toggle}
            aria-pressed={Boolean(show)}
            onClick={() => setShow(!show)}
          >
            <EyeIcon closed={!show} />
          </button>
        ) : null}
      </div>
      <div hidden={!open} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {pending ? (
          <p role="status" className="field-hint">
            {t('Loading the gallery…')}
          </p>
        ) : null}
        {failed ? (
          <div role="alert" className="message message--danger">
            {failed.error?.message}
            <button type="button" className="btn btn--plain" onClick={() => failed.refetch()}>
              {t('Try again')}
            </button>
          </div>
        ) : null}
        {!pending && !failed && !threads.length ? (
          <p className="field-hint">{t('No comments.')}</p>
        ) : null}
        {threads.map((discussion) => (
          <Thread
            key={`${discussion.gallery.id}/${discussion.number}`}
            discussion={discussion}
            active={active}
            activate={activate}
          />
        ))}
      </div>
    </>
  )
  return {
    open,
    close: () => setOpen(false),
    panel,
    overlay:
      show && placed.length
        ? (width: number, height: number) => (
            <Shapes
              placed={placed}
              active={active}
              onActivate={(key) => activate(String(key))}
              tool={null}
              onDrawn={() => undefined}
              width={width}
              height={height}
              zoom={1}
            />
          )
        : null,
  }
}
