import { useState, type ReactNode } from 'react'
import LoadFailed from '../components/LoadFailed'
import { SelectMark } from '../components/SelectMark'
import { CommentIcon, StarIcon } from '../shared/icons/FeedbackIcons'
import { formatDate } from '../shared/format'
import { count, t } from '../shared/i18n'
import type { Gallery, Photo } from './api'

/** One photograph and its context. On a narrow screen the photograph comes first. */
export function GalleryIntro({
  gallery,
  heading: Heading = 'h1',
  photo,
  children,
}: {
  gallery: Pick<Gallery, 'title' | 'sender' | 'text' | 'photos' | 'complete' | 'ends_at'>
  heading?: 'h1' | 'h3'
  photo: ReactNode
  children: ReactNode
}) {
  const { photos, title, sender, text, ends_at, complete } = gallery
  const details = [
    sender ? t('From {sender}', { sender }) : null,
    complete === false
      ? count(
          photos.length,
          '{n} photo · more are being added',
          '{n} photos · more are being added'
        )
      : count(photos.length, '{n} photo', '{n} photos'),
    ends_at ? t('available until {date}', { date: formatDate(ends_at) }) : null,
  ]
  return (
    <div className="flex flex-col items-center gap-5 md:flex-row md:items-start md:justify-center md:gap-8 lg:gap-10">
      {photo}
      <header className="w-full min-w-0 max-w-xl space-y-5 [overflow-wrap:anywhere] md:w-80 md:shrink-0 md:self-center lg:w-88">
        <div>
          <Heading className="text-title2 lg:text-title">{title}</Heading>
          <p className="field-hint">{details.filter(Boolean).join(' · ')}</p>
          {text ? <p className="mt-3 whitespace-pre-wrap text-body">{text}</p> : null}
        </div>
        {children}
      </header>
    </div>
  )
}

/** A preview for the first photo and thumbnails in the rows below. */
export function GalleryPhoto({
  src,
  photo,
  featured,
  coverOnly,
  comments,
  selectable,
  locked,
  selecting,
  onToggle,
  onOpen,
}: {
  src: string
  photo: Photo
  featured: boolean
  coverOnly?: boolean
  comments: number
  selectable: boolean
  locked: boolean
  selecting: boolean
  onToggle: (range: boolean) => void
  onOpen: () => void
}) {
  const [failed, setFailed] = useState(false)
  const { number, width, height, chosen, stars } = photo
  const select = t('Select photo {value}', { value: number })
  // The scroll area excludes the selection bar, even when its text wraps.
  // Limit both dimensions so the button follows the edges of the photograph.
  return (
    <div
      className={
        featured
          ? 'relative min-w-0 max-w-full [--photo-height:min(65dvh,100cqh_-_3rem)] md:[--photo-height:min(80dvh,100cqh_-_3rem)]'
          : 'absolute inset-0'
      }
      style={
        featured
          ? {
              width: `calc(var(--photo-height) * ${width / height})`,
              aspectRatio: `${width} / ${height}`,
            }
          : undefined
      }
    >
      {failed ? (
        <div className="absolute inset-0 grid items-center overflow-y-auto rounded-tile bg-surface-muted">
          <LoadFailed onRetry={() => setFailed(false)}>
            {t('Could not load photo {value}.', { value: number })}
          </LoadFailed>
        </div>
      ) : (
        <button
          type="button"
          onClick={(event) => {
            const keys = event.shiftKey || event.ctrlKey || event.metaKey
            if (selecting || (keys && selectable && !coverOnly)) onToggle(event.shiftKey)
            else onOpen()
          }}
          aria-pressed={selecting ? chosen : undefined}
          aria-label={
            coverOnly
              ? t('Open cover photo')
              : selecting
                ? select
                : t('Open photo {value}', { value: number })
          }
          className="block h-full w-full overflow-hidden rounded-tile bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <img
            src={src}
            onError={() => setFailed(true)}
            alt=""
            loading={featured ? 'eager' : 'lazy'}
            className={`h-full w-full ${featured ? 'object-contain' : 'object-cover'}`}
          />
        </button>
      )}
      {coverOnly || failed ? null : (
        <>
          {chosen ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-tile border-3 border-primary"
            />
          ) : null}
          {selecting ? (
            <span className="pointer-events-none absolute right-0 top-0 flex h-control w-control items-center justify-center">
              <SelectMark selected={chosen} />
            </span>
          ) : selectable || (locked && chosen) ? (
            <button
              type="button"
              aria-pressed={chosen}
              aria-label={select}
              title={select}
              disabled={locked}
              onClick={(event) => onToggle(event.shiftKey)}
              className="absolute right-0 top-0 flex h-control w-control items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-focus"
            >
              <SelectMark selected={chosen} />
            </button>
          ) : null}
          {stars || comments ? (
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 flex gap-1">
              {stars ? (
                <span className="badge badge--photo">
                  <StarIcon filled className="h-3 w-3" />
                  <span className="sr-only">{count(stars, '{n} star', '{n} stars')}</span>
                  <span aria-hidden="true">{stars}</span>
                </span>
              ) : null}
              {comments ? (
                <span className="badge badge--photo">
                  <CommentIcon className="h-3 w-3" />
                  <span className="sr-only">{count(comments, '{n} comment', '{n} comments')}</span>
                  <span aria-hidden="true">{comments}</span>
                </span>
              ) : null}
            </span>
          ) : null}
        </>
      )}
    </div>
  )
}
