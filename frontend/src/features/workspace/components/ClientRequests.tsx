import { useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import LoadFailed from '../../../components/LoadFailed'
import Loading from '../../../components/Loading'
import {
  fetchGallery,
  type ClientFilter,
  type ClientReview,
  type GalleryDetail,
} from '../../../shared/api/galleries'
import { count as countOf, t } from '../../../shared/i18n'
import { CommentIcon } from '../../../shared/icons/FeedbackIcons'
import { Shapes, type Placed } from '../../../visitor/Shapes'
import { Comments, Composer } from '../../../visitor/Talk'
import { matchesReview, photoVersion, visitorLabel } from '../../galleries/ClientFeedbackFilters'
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
  type?: Photo['type']
  version: number
  reviews: ClientReview[]
  matches: Set<number>
  comments: ReturnType<typeof forOwner>[]
  matchingComments: Set<number>
  labels: Map<number, string>
}

/** The gallery and photo number belong to the composer, even when two galleries share a name. */
function Thread({
  discussion: {
    gallery,
    number,
    type,
    version,
    reviews,
    matches,
    comments,
    matchingComments,
    labels,
  },
  hidden,
  active,
  activate,
}: {
  discussion: Discussion
  hidden: boolean
  active: string | null
  activate: (key: string) => void
}) {
  const work = useGalleryWork(gallery)
  const byId = new Map(comments.map((comment) => [comment.id, comment]))
  const keyOf = (id: number) => `${gallery.id}/${id}`
  return (
    <section className="space-y-3" hidden={hidden}>
      <h3 className="break-words text-body font-semibold">
        {gallery.title}
        {type ? ` · ${type}` : null}
      </h3>
      {gallery.feedback_revision !== undefined ? (
        <p className="field-hint">
          {t('Feedback version {version}', { version: gallery.feedback_revision })}
        </p>
      ) : null}
      {reviews.map((review) =>
        review.stars || review.chosen ? (
          <div key={review.visitor} className="space-y-1">
            <p className="break-words text-footnote font-semibold">
              {visitorLabel(gallery, review.visitor)}
              {matches.has(review.visitor) ? (
                <span className="badge ml-2">{t('Matches filter')}</span>
              ) : null}
            </p>
            <p className="text-body">
              {[
                review.stars ? countOf(review.stars, '{n} star', '{n} stars') : null,
                review.chosen ? t('Selected by the client') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {review.stars && review.version != null ? (
              <p className="field-hint">{photoVersion(review.version, review.current_version)}</p>
            ) : null}
          </div>
        ) : null
      )}
      <Comments
        comments={comments}
        active={comments.find((c) => keyOf(c.id) === active)?.id}
        labels={labels}
        onActivate={(id) => activate(keyOf(id))}
        actions={(comment) => (
          <>
            {matchingComments.has(comment.id) ? (
              <span className="badge">{t('Matches filter')}</span>
            ) : null}
            {byId.get(comment.id)?.version != null ? (
              <p className="field-hint">{photoVersion(byId.get(comment.id)?.version, version)}</p>
            ) : null}
            {comment.shape && !labels.has(comment.id) ? (
              <p className="field-hint">
                {byId.get(comment.id)?.frame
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
        <>
          <p className="field-hint">
            {t('Everyone with the current gallery link can read your reply.')}
          </p>
          <Composer
            label={t('Answer about this photo')}
            onSend={(text) => work.answer(number, text)}
            filled={false}
          />
        </>
      ) : null}
    </section>
  )
}

/** Kept above the tools so closing the discussion can leave the marks on the photo. */
export function useClientRequests(
  photo: Photo | null,
  edits: QuickFixState | null,
  ratio: number,
  reveal?: () => void,
  filter: ClientFilter = {},
  initiallyOpen = false
) {
  const [open, setOpen] = useState(initiallyOpen)
  const [show, setShow] = useState<boolean | null>(initiallyOpen || null)
  const [all, setAll] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const feedback = photo?.feedback
  const ids = [
    ...new Set([
      ...(feedback?.galleries ?? []),
      ...(feedback?.reviews ?? []).map((r) => r.gallery),
    ]),
  ]
  const queries = useQueries({
    queries: ids.map((id) => ({
      queryKey: galleryKey(id),
      queryFn: () => fetchGallery(id),
      enabled: open || Boolean(show),
      refetchInterval: open ? 5_000 : (false as const),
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
    for (const copy of gallery.photos) {
      const { number, asset_id, version } = copy
      if (asset_id !== photo.id && !(photo.isStacked && asset_id === photo.pairedAssetId)) continue
      const onCopy = (r: ClientReview) => r.gallery === gallery.id && r.number === number
      const reviews = [...(copy.reviews ?? feedback.reviews?.filter(onCopy) ?? [])]
      const visitors = new Set(feedback.matches?.filter(onCopy).map((r) => r.visitor))
      // The detail request may already contain the visitor’s latest change.
      const matches = new Set(
        reviews
          .filter((r) => visitors.has(r.visitor) && matchesReview(r, filter))
          .map((r) => r.visitor)
      )
      const comments = gallery.comments
        .filter((c) => c.number === number)
        .map((c) => {
          if (c.by_owner || c.visitor_id == null) return forOwner(c)
          return { ...forOwner(c), name: visitorLabel(gallery, c.visitor_id) }
        })
      if (!comments.length && !reviews.length) continue
      const matchingComments = new Set(
        comments
          .filter(
            (c) =>
              !c.by_owner &&
              c.visitor_id != null &&
              matches.has(c.visitor_id) &&
              (!filter.marked || c.shape) &&
              (filter.comment !== 'open' || !c.done) &&
              (filter.comment !== 'done' || c.done)
          )
          .map((c) => c.id)
      )
      reviews.sort((a, b) => Number(matches.has(b.visitor)) - Number(matches.has(a.visitor)))
      comments.sort(
        (a, b) => Number(matchingComments.has(b.id)) - Number(matchingComments.has(a.id))
      )
      const type = photo.isStacked
        ? photo.id === asset_id
          ? photo.type
          : (photo.pairedAssetType ?? undefined)
        : undefined
      threads.push({
        gallery,
        number,
        version,
        type,
        reviews,
        matches,
        comments,
        matchingComments,
        labels: new Map(),
      })
    }
  }
  threads.sort((a, b) => Number(Boolean(b.matches.size)) - Number(Boolean(a.matches.size)))
  const hasOthers =
    threads.some((thread) => thread.matches.size) &&
    threads.some(
      ({ reviews, matches, comments, matchingComments }) =>
        reviews.some((review) => !matches.has(review.visitor)) ||
        matchingComments.size !== comments.length
    )
  const onlyMatches = hasOthers && !all
  for (const thread of threads) {
    if (onlyMatches) {
      thread.reviews = thread.reviews.filter((r) => thread.matches.has(r.visitor))
      thread.comments = thread.comments.filter((c) => thread.matchingComments.has(c.id))
    }
    for (const { id, frame, shape, done } of thread.comments) {
      if (!shape || !frame) continue
      const mark = clientMark(shape, frame, current, ratio, photo.turn ?? 0)
      if (!mark) continue
      const label = String(placed.length + 1)
      placed.push({ ...mark, label, key: `${thread.gallery.id}/${id}`, done })
      thread.labels.set(id, label)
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
          {feedback.reviews?.length
            ? t('Client feedback')
            : count
              ? t('Open requests ({count})', { count })
              : t('Client comments')}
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
        {feedback.reviews?.length && count ? (
          <p className="field-hint">{t('Open requests ({count})', { count })}</p>
        ) : null}
        {hasOthers ? (
          <button
            type="button"
            className="btn btn--secondary btn--compact"
            onClick={() => setAll(!all)}
          >
            {all ? t('Show matching feedback') : t('Show all feedback')}
          </button>
        ) : null}
        {pending ? <Loading>{t('Loading the gallery…')}</Loading> : null}
        {failed ? (
          <LoadFailed onRetry={() => failed.refetch()} busy={failed.isFetching}>
            {failed.error?.message}
          </LoadFailed>
        ) : null}
        {!pending && !failed && !threads.length ? (
          <p className="field-hint">{t('No comments.')}</p>
        ) : null}
        {threads.map((discussion) => (
          <Thread
            key={`${discussion.gallery.id}/${discussion.number}`}
            discussion={discussion}
            hidden={onlyMatches && !discussion.matches.size}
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
