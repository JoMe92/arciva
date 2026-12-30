import { PhoneIcon } from '../../../shared/icons/PhoneIcon'
import PeopleIcon from '../../../shared/icons/PeopleIcon'
import { CommentIcon } from '../../../shared/icons/FeedbackIcons'
import React, {
  memo,
  useContext,
  useState,
  useRef,
  useEffect,
  useCallback,
  useLayoutEffect,
  useMemo,
} from 'react'
import { Photo, GridSelectOptions } from '../types'
import {
  createDefaultQuickFixState,
  QuickFixState,
  developmentOf,
  renderedPayload,
  withoutLook,
} from '../quickFixState'
import { useQuickFixRenderer, type RenderedPreview } from '../worker/useQuickFixRenderer'
import { useThumbRender } from '../worker/useThumbRender'
import { COLOR_MAP, developedPreview } from '../utils'
import { FilmEditsContext, finishedThumb, useFilmThumb } from '../film/filmThumb'
import { profilePreviewUrl, type Development } from '../../../shared/api/profiles'
import { canReadPhonePart, fetchPhonePart } from '../../../shared/api/phonePart'
import { finishedSize, FULL_FRAME, visibleRect, type CropDraft } from '../cropUtils'
import { tellShownPixels } from '../shownPixels'
import { tellPhotoZoom } from '../photoZoom'
import { coversPhotos, isTyping } from '../../../shared/keyboard'
import BlurredPhoto from '../../../components/BlurredPhoto'
import BrokenPhoto from '../../../components/BrokenPhoto'
import { pictureFailed, useUnreadable } from '../../../shared/phonePictures'
import PlaceSign, { placeText } from '../../../components/PlaceSign'
import { usePhotoPlaces, type PhotoPlace } from '../../../shared/photoPlaces'
import { RawPlaceholderFrame } from '../../../components/RawPlaceholder'
import PendingPhoto from '../../../components/PendingPhoto'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, StackIcon } from './icons'
import { StarIcon, Badge, BadgeConfig } from './Common'
import { EditsComing } from './EditsComing'
import { ZoomControls } from './ZoomControls'
import { CropFrame } from './CropFrame'
import { LargePhoto } from './LargePhoto'
import { ImageHistory, OpenThumbnail, type RecentImages } from '../../../shared/recentImages'
import { usePreviewNeighbours } from '../../../shared/hooks/usePreviewNeighbours'
import { ClippingShade, PhotoTonesPanel, useShownPixels } from './PhotoTonesPanel'
import { SplitView } from './SplitView'
import type { PhotoAids } from '../usePhotoAids'
import { createPhotoMap } from '../layers/photoMap'
import { cropFromPayload, geometryFromPayload } from '../edits/crop'
import { LinesOnPhoto, PhotoGrid } from '../perspective/LinesOnPhoto'
import type { LineTool } from '../perspective/useLineTool'
import { FaintSpotsView } from '../layers/FaintSpotsView'
import { PhotoToolOverlay } from '../layers/PhotoToolOverlay'
import type { LocalEdits } from '../layers/useLocalEdits'
import { PhotoGridLayout, type GridHandle } from './PhotoGridLayout'
import type { DateName } from '../../../shared/dateScale'
import type { GridPlace } from '../../../shared/gridPlace'
import { MIN_COLUMNS, useThumbSize } from '../../../shared/thumbSize'
import { useHoldsBack, usePicture, usePictureChance } from '../../../shared/mobileData'
import { PREVIEW_LONG_EDGE, useSharpPart } from '../../../shared/hooks/useSharpPart'
import { boxOfPart, exactRatio, onPixel, snappedZoom, useOrigin } from '../../../shared/photoPixels'
import { isBroken, isNotUploaded, problemOf, typeLabel } from '../photoFacts'
import VideoPlayer from '../../../shared/components/VideoPlayer'
import { SelectButton, SelectMark } from '../../../components/SelectMark'
import { useMayDrawEdits } from '../../../shared/hooks/useFastScroll'
import { gridSizes } from '../../../shared/api/gridImages'
import { GridPicture, PhotoArea } from '../../../shared/components/GridPicture'
import { SwipeNeighbours } from '../../../shared/components/SwipeNeighbours'
import { DOUBLE_TAP_MS, useSingleTap } from '../../../shared/hooks/useSingleTap'
import { useSwipeTrack } from '../../../shared/hooks/useSwipeTrack'
import { useSteady } from '../../../shared/hooks/useSteady'
import { useVisibleRange } from '../../../shared/hooks/useVisibleRange'
import {
  openSuggestion,
  PhotoSuggestion,
  SuggestionBadge,
  SuggestionsContext,
} from '../../ai/suggestions'
import { openDiscard, PhotoDiscard } from '../../ai/discard'
import { t, count as countOf } from '../../../shared/i18n'
import { colorName } from '../../../shared/colorName'

/** Above the photo, which would hide a ring of the tile itself. */
const SELECTED_FRAME =
  'after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-[3px] after:ring-inset after:ring-primary'

export function GridView({
  items,
  size,
  gap = 12,
  onOpen,
  onSelect,
  onMenu,
  onToggleStack,
  selectedIds,
  compact = false,
  selecting = false,
  dateLabel,
  place,
  listKey,
  adjustmentsOf,
  developmentOfPhoto,
  handle,
}: {
  items: Photo[]
  size: number
  gap?: number
  onOpen: (idx: number) => void
  onSelect?: (idx: number, options?: GridSelectOptions) => void
  /** A right-click on a photo, or a long press. */
  onMenu?: (idx: number, event: React.MouseEvent) => void
  onToggleStack?: (photo: Photo) => void
  selectedIds?: Set<string>
  /** Touch layout: a tap opens the photo unless `selecting` is on. */
  compact?: boolean
  selecting?: boolean
  /** Only for photos sorted by date. */
  dateLabel?: (photo: Photo) => DateName
  place?: React.RefObject<GridPlace>
  listKey?: string
  /** The edits to show, with those of a slider that is being moved. */
  adjustmentsOf?: (photoId: string) => QuickFixState | null
  /** The offline check visits every file, including those outside the grid window. */
  developmentOfPhoto?: (photoId: string) => Development | null
  handle?: React.RefObject<GridHandle | null>
}) {
  const thumbSize = useThumbSize()
  const fileOf = useCallback(
    (photo: Photo) =>
      // What is only on this phone has a sign that says so, and opens in any case.
      isBroken(photo) || photo.onPhone
        ? undefined
        : // Films are never kept.
          photo.type === 'VIDEO'
          ? null
          : photo.type === 'RAW' && !photo.reduced
            ? (profilePreviewUrl(photo.previewSrc, developmentOfPhoto?.(photo.id)) ?? undefined)
            : (photo.previewSrc ?? undefined),
    [developmentOfPhoto]
  )
  const placeOf = usePhotoPlaces(items, fileOf)
  if (compact) {
    return (
      <PhotoGridLayout
        items={items}
        minTileWidth={thumbSize}
        minColumns={MIN_COLUMNS}
        gap={4}
        padding={4}
        dateLabel={dateLabel}
        place={place}
        handle={handle}
        listKey={listKey}
        itemKey={(photo) => photo.id}
        pinch
      >
        {(p, idx, tileWidth) => {
          const selected = selecting && Boolean(selectedIds?.has(p.id))
          const tile = (
            <button
              data-grid-index={idx}
              type="button"
              onClick={() => (selecting ? onSelect?.(idx, { ctrlKey: true }) : onOpen(idx))}
              onContextMenu={(event) => onMenu?.(idx, event)}
              aria-label={[
                selecting
                  ? t('Select {name}', { name: p.name || t('photo') })
                  : t('Open {title}', { title: p.name || t('photo') }),
                requestLabel(p),
                p.onPhone && t('only on this phone'),
                problemOf(p),
                placeText(placeOf(p)),
              ]
                .filter(Boolean)
                .join(', ')}
              aria-pressed={selecting ? selected : undefined}
              className={`relative aspect-square overflow-hidden rounded-md bg-[var(--placeholder-bg-beige,#F3EBDD)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${p.rejected ? 'opacity-45' : ''} ${selected ? SELECTED_FRAME : ''}`}
            >
              <GridImage
                photo={p}
                state={adjustmentsOf?.(p.id)}
                size={tileWidth}
                alt=""
                fit="object-cover"
              />
              {problemOf(p) ? (
                <BrokenBadge photo={p} />
              ) : p.type === 'VIDEO' || p.exported || p.onPhone ? (
                <span className="pointer-events-none absolute left-1 top-1 flex flex-col items-start gap-1">
                  {p.type === 'VIDEO' || p.exported ? (
                    <span className="badge badge--photo">{typeLabel(p)}</span>
                  ) : null}
                  {p.onPhone ? (
                    <span
                      // Below the circle for selecting, which would cover its end.
                      className={`badge badge--photo ${selecting && p.type !== 'VIDEO' && !p.exported ? 'mt-7' : ''}`}
                    >
                      {t('On phone')}
                    </span>
                  ) : null}
                </span>
              ) : null}
              <CompactThumbBadges photo={p} place={placeOf(p)} />
              <RequestBadge photo={p} compact />
              {selecting ? (
                <span className="absolute right-1.5 top-1.5">
                  <SelectMark selected={selected} />
                </span>
              ) : null}
            </button>
          )
          return p.stack ? (
            <div className="relative grid">
              {tile}
              <StackButton
                photo={p}
                onToggle={onToggleStack}
                className="left-0 top-0 items-start"
              />
            </div>
          ) : (
            tile
          )
        }}
      </PhotoGridLayout>
    )
  }
  return (
    <PhotoGridLayout
      items={items}
      minTileWidth={size}
      gap={gap}
      padding={12}
      captionHeight={30}
      dateLabel={dateLabel}
      place={place}
      handle={handle}
      listKey={listKey}
      itemKey={(photo) => photo.id}
    >
      {(p, idx, tileWidth) => (
        <div
          onContextMenu={(event) => onMenu?.(idx, event)}
          className={`group border bg-[var(--surface,#FFFFFF)] flex flex-col transition-shadow ${
            selectedIds?.has(p.id)
              ? 'border-primary shadow-[0_0_0_1px_var(--primary)]'
              : 'border-border'
          }`}
        >
          <div className="relative aspect-square w-full overflow-hidden bg-[var(--placeholder-bg-beige,#F3EBDD)] flex items-center justify-center">
            <button
              className="absolute inset-0 flex items-center justify-center focus-visible:outline focus-visible:outline-[3px] focus-visible:-outline-offset-[3px] focus-visible:outline-focus"
              type="button"
              data-grid-index={idx}
              onKeyDown={(event) => {
                // Like a double click. The space bar selects, like a click.
                if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.shiftKey)
                  return
                event.preventDefault()
                onOpen(idx)
              }}
              onClick={(event) =>
                onSelect?.(idx, {
                  shiftKey: event.shiftKey,
                  metaKey: event.metaKey,
                  ctrlKey: event.ctrlKey,
                })
              }
              onDoubleClick={() => onOpen(idx)}
              aria-label={[
                t('Open {value}', { value: p.name || t('photo') }),
                requestLabel(p),
                placeText(placeOf(p)),
              ]
                .filter(Boolean)
                .join(', ')}
            >
              <GridImage
                photo={p}
                state={adjustmentsOf?.(p.id)}
                size={tileWidth}
                alt={p.name}
                fit="object-contain"
              />
            </button>
            <ThumbContent p={p} place={placeOf(p)} />
            <RequestBadge photo={p} />
            <StackButton
              photo={p}
              onToggle={onToggleStack}
              className="bottom-0 right-0 items-end justify-end"
            />
            {onSelect ? (
              <SelectButton
                name={p.name || t('photo')}
                selected={Boolean(selectedIds?.has(p.id))}
                onClick={(event) =>
                  onSelect(idx, { shiftKey: event.shiftKey, ctrlKey: !event.shiftKey })
                }
              />
            ) : null}
          </div>
          {/* The name belongs to the tile. The button above serves the keyboard. */}
          <div
            className="cursor-pointer"
            onClick={(event) =>
              onSelect?.(idx, {
                shiftKey: event.shiftKey,
                metaKey: event.metaKey,
                ctrlKey: event.ctrlKey,
              })
            }
            onDoubleClick={() => onOpen(idx)}
          >
            <ThumbCaption p={p} />
          </div>
        </div>
      )}
    </PhotoGridLayout>
  )
}

function requestSummary(photo: Photo) {
  const item = photo.feedback
  const ratings = (item?.matches ?? item?.reviews)?.filter(({ stars }) => stars > 0) ?? []
  const stars =
    ratings.length && ratings.every((review) => review.stars === ratings[0].stars)
      ? ratings[0].stars
      : 0
  const rating = stars
    ? countOf(stars, 'Client rating of {n} star', 'Client rating of {n} stars')
    : ratings.length
      ? countOf(ratings.length, '{n} client rating', '{n} client ratings')
      : null
  const open = item?.matchingOpen ?? item?.open_comments
  const type = photo.isStacked && photo.displayType === photo.type ? photo.type : null
  const label = [
    type,
    rating,
    open &&
      (item?.matchingOpen !== undefined
        ? t('Matching open requests ({count})', { count: open })
        : t('Open requests ({count})', { count: open })),
  ]
    .filter(Boolean)
    .join(', ')
  return { stars, ratings, open, type, label }
}

const requestLabel = (photo: Photo) => requestSummary(photo).label

function RequestBadge({ photo, compact }: { photo: Photo; compact?: boolean }) {
  const { stars, ratings, open, type, label } = requestSummary(photo)
  if (!label) return null
  return (
    <span
      title={label}
      aria-hidden="true"
      className={`badge badge--photo pointer-events-none absolute max-w-full flex-wrap justify-center gap-0.5 px-1 ${compact ? 'left-1/2 top-1 -translate-x-1/2' : 'bottom-1 left-1'}`}
    >
      {type}
      {ratings.length ? (
        <span className="inline-flex items-center gap-0.5">
          <PeopleIcon className="h-4 w-4" />
          {stars || ratings.length}
          {stars ? <StarIcon filled className="h-3 w-3" /> : null}
        </span>
      ) : null}
      {open ? (
        <span className="inline-flex items-center gap-0.5">
          <CommentIcon className="h-4 w-4" />
          {open}
        </span>
      ) : null}
    </span>
  )
}

/** On small pictures without a caption, which has a word for it. */
function BrokenBadge({ photo }: { photo: Photo }) {
  return (
    <span className="pointer-events-none absolute left-1 top-1 flex">
      <Badge
        label={isNotUploaded(photo) ? t('Missing') : t('Error')}
        tone="danger"
        icon="!"
        ariaLabel={
          isBroken(photo)
            ? t('Could not be processed')
            : isNotUploaded(photo)
              ? t('Not uploaded')
              : t('File is incomplete')
        }
      />
    </span>
  )
}

/**
 * The small picture of a photo, or the placeholder if there is none or it is gone. With `memo`,
 * like all parts of a tile: a list draws again with every key, and has up to 60 of them.
 */
const Thumb = memo(function Thumb({
  photo,
  src: file,
  srcSet,
  ownFilm = false,
  ...image
}: {
  photo: Photo
  /** The caller develops the scan. */
  ownFilm?: boolean
} & Partial<React.ComponentProps<typeof GridPicture>>) {
  // A scan of film is shown as the photo it was developed to.
  const developed = useFilmThumb(ownFilm ? undefined : photo.id, photo.thumbSrc ?? undefined)
  const src = developed ?? file
  // A new address is a new chance, for example after the photo was processed again.
  const [failed, setFailed] = useState<string | null>(null)
  const chance = usePictureChance(photo.thumbSrc)
  const picture = usePicture(photo.thumbSrc)
  const holdsBack = useHoldsBack()
  const unreadable = useUnreadable(photo.thumbSrc)
  if (isBroken(photo) || isNotUploaded(photo) || unreadable)
    return <BrokenPhoto codes={photo.metadataWarnings} />
  if (picture !== 'load')
    return (
      <BlurredPhoto
        placeholder={photo.placeholder}
        signed={picture === 'missing'}
        className="h-full w-full"
      />
    )
  // The scan would only flash until the photo is there.
  if (developed === undefined) return <PhotoArea ratio={image.ratio} />
  const attempt = `${src} ${chance}`
  if (!src || failed === attempt) return <PendingPhoto name={photo.name || t('Photo')} />
  return (
    <GridPicture
      {...image}
      src={src}
      srcSet={holdsBack ? undefined : srcSet}
      onError={() => {
        setFailed(attempt)
        void pictureFailed(src)
      }}
    />
  )
})

/** How many photos are in the stack. Opens and closes it. */
function StackButton({
  photo,
  onToggle,
  className,
}: {
  photo: Photo
  onToggle?: (photo: Photo) => void
  className: string
}) {
  const { stack } = photo
  if (!stack) return null
  return (
    <button
      type="button"
      onClick={() => onToggle?.(photo)}
      aria-expanded={stack.open}
      aria-label={t('Stack of {count} photos', { count: stack.count })}
      title={stack.open ? t('Close the stack (Shift + S)') : t('Open the stack (Shift + S)')}
      className={`absolute flex h-control min-w-control p-1 ${className}`}
    >
      <StackBadge stack={stack} />
    </button>
  )
}

function StackBadge({ stack }: { stack: NonNullable<Photo['stack']> }) {
  return (
    <span className={`badge badge--photo ${stack.open && !stack.top ? 'opacity-70' : ''}`}>
      <StackIcon className="h-4 w-4" aria-hidden="true" />
      {stack.top ? stack.count : null}
    </span>
  )
}

/** Reuse the exact variant that the browser selected for the grid. */
const cachedThumb = (photo: Photo, history: RecentImages) =>
  history.get(photo.thumbSrc) ?? photo.thumbSrc ?? undefined

/** Only the small picture shows the adjustments of a photo without rendering them. */
const swipeNeighbour = (history: RecentImages, photo: Photo | undefined, state?: QuickFixState) => {
  if (!photo) return null
  const placeholder =
    finishedThumb(photo.thumbSrc ?? undefined, state) ?? cachedThumb(photo, history)
  return {
    id: photo.id,
    src: (photo.hasEdits ? placeholder : photo.previewSrc) ?? placeholder,
    placeholder,
  }
}

/** The small picture of a photo with its edits, or null as long as there is none. */
function useEditedThumb(
  photo: Photo,
  state: QuickFixState | null | undefined,
  /** The file without edits. */
  file: string | null,
  mayRender: boolean
) {
  const isVideo = photo.type === 'VIDEO'
  const adjustments = useMemo(
    () => (state && !isVideo ? renderedPayload(state) : null),
    [isVideo, state]
  )
  const development = photo.type === 'RAW' && !photo.onPhone ? developmentOf(state) : null
  return useThumbRender(
    photo.id,
    development ? profilePreviewUrl(photo.previewSrc, development, 'thumb') : file,
    adjustments ?? (development ? NO_ADJUSTMENTS : null),
    mayRender
  )
}

/** A small photo with its edits, as in the filmstrip. It takes the picture of the grid if there is one. */
export function StripImage({ photo, state }: { photo: Photo; state?: QuickFixState | null }) {
  const file = cachedThumb(photo, useContext(ImageHistory))
  const image = useEditedThumb(photo, state, file ?? null, true)
  const isFilm = Boolean(state?.film) && photo.type !== 'VIDEO'
  return (
    <>
      <Thumb
        photo={photo}
        ownFilm={isFilm}
        src={file}
        alt={photo.name}
        covered={Boolean(image)}
        className={`h-full w-full object-cover ${image || isFilm ? 'invisible' : ''}`}
      />
      {image ? (
        <RenderedImage
          image={image}
          alt={photo.name}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}
    </>
  )
}

/** A photo in the grid with its edits. The file without them stays until they are drawn. */
const GridImage = memo(function GridImage({
  photo,
  state,
  size,
  alt,
  fit,
}: {
  photo: Photo
  state?: QuickFixState | null
  size: number
  alt: string
  fit: 'object-cover' | 'object-contain'
}) {
  const history = useContext(ImageHistory)
  // Eviction of an old address must not remove edits from a tile still in view.
  const [loaded, setLoaded] = useState<{
    thumb: Photo['thumbSrc']
    src: string
    history: RecentImages
  } | null>(null)
  const file =
    loaded && loaded.history === history && loaded.thumb === photo.thumbSrc
      ? loaded.src
      : history.get(photo.thumbSrc)
  const isFilm = Boolean(state?.film) && photo.type !== 'VIDEO'
  const image = useEditedThumb(photo, state, file ?? null, useMayDrawEdits())
  // For a scan only the picture inside its edges is shown.
  const side = isFilm ? size / (state?.crop.rect?.width ?? 1) : size
  return (
    <>
      {/* The browser chooses the sharper file only where the tile needs it. */}
      <Thumb
        photo={photo}
        ownFilm={isFilm}
        onLoad={(event) => {
          const src = event.currentTarget.currentSrc
          setLoaded({ thumb: photo.thumbSrc, src, history })
        }}
        src={photo.thumbSrc ?? undefined}
        srcSet={photo.gridSrcSet ?? undefined}
        sizes={gridSizes(
          side,
          side,
          photo.aspectRatio,
          fit === 'object-cover' ? 'cover' : 'contain'
        )}
        alt={alt}
        ratio={fit === 'object-contain' ? photo.aspectRatio : null}
        covered={Boolean(image)}
        // A negative would only flash until the photo is there.
        className={`h-full w-full ${fit} ${image || isFilm ? 'invisible' : ''}`}
      />
      {image ? (
        <RenderedImage image={image} alt={alt} className={`absolute inset-0 ${fit}`} />
      ) : null}
    </>
  )
})

const NO_ADJUSTMENTS = {}

function CompactThumbBadges({ photo, place }: { photo: Photo; place?: PhotoPlace }) {
  const suggestion = openSuggestion(photo, useContext(SuggestionsContext))
  // Two phones on one photo would only confuse, and "On phone" says more.
  const fromPhone = photo.source === 'phone' && !place && !photo.onPhone
  if (
    !photo.rating &&
    !photo.picked &&
    photo.tag === 'None' &&
    !photo.hasEdits &&
    !suggestion &&
    !openDiscard(photo) &&
    !fromPhone &&
    !place
  )
    return null
  return (
    <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-4 text-[11px] font-semibold text-white">
      {photo.rating ? (
        <span className="inline-flex items-center gap-0.5">
          <StarIcon filled className="h-3 w-3" />
          {photo.rating}
        </span>
      ) : null}
      <SuggestionBadge suggestion={suggestion} onPhoto />
      <PhotoDiscard photo={photo} onPhoto />
      {photo.picked ? <CheckIcon className="h-3.5 w-3.5" aria-label={t('Picked')} /> : null}
      {photo.hasEdits ? <span title={t('Has adjustments')}>±</span> : null}
      {place ? <PlaceSign place={place} /> : null}
      {fromPhone ? <PhoneIcon className="h-3.5 w-3.5" aria-label={t('From the phone')} /> : null}
      {photo.tag !== 'None' ? (
        <span
          className="ml-auto h-2.5 w-2.5 rounded-full border border-white"
          style={{ backgroundColor: COLOR_MAP[photo.tag] }}
        />
      ) : null}
    </span>
  )
}

/** Paints renderer output directly, without encoding it to an image file first. */
const { crop: NO_CROP, geometry: NO_GEOMETRY } = createDefaultQuickFixState()

/** Everything that is left after turning the photo. */
const wholePhoto = (rotation: number) =>
  rotation ? { ...NO_CROP, rotation, rect: FULL_FRAME } : NO_CROP

/** Whether nothing of the photo was cut off. */
function showsWhole({ crop }: RenderedPreview['adjustments']): boolean {
  if (!crop) return true
  const rect = crop.rect
  return Boolean(rect && rect.width === 1 && rect.height === 1)
}

function RenderedImage({
  image,
  alt,
  className = 'object-contain',
}: {
  image: ImageData
  alt: string
  className?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (canvas.width !== image.width) canvas.width = image.width
    if (canvas.height !== image.height) canvas.height = image.height
    canvas.getContext('2d')?.putImageData(image, 0, 0)
  }, [image])
  return (
    <canvas
      ref={canvasRef}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      className={`pointer-events-none h-full w-full select-none ${className}`}
    />
  )
}

type Point = { x: number; y: number }

/** A photo of the strip. Going through the photos changes only two of them. */
const StripPhoto = memo(function StripPhoto({
  photo: p,
  edits,
  index,
  size,
  open,
  selected,
  compact,
  onPress,
  onMenu,
}: {
  photo: Photo
  edits?: QuickFixState | null
  index: number
  size: number
  /** It is shown large. */
  open: boolean
  /** Undefined where photos cannot be selected. */
  selected?: boolean
  compact: boolean
  onPress: (index: number, event: React.MouseEvent) => void
  onMenu: (index: number, event: React.MouseEvent) => void
}) {
  return (
    <div
      className="flex shrink-0 flex-col items-stretch text-[11px] leading-tight"
      style={{ width: size }}
    >
      <button
        data-thumb-index={index}
        onContextMenu={(event) => onMenu(index, event)}
        onClick={(event) => onPress(index, event)}
        aria-current={open ? 'true' : undefined}
        aria-pressed={selected}
        className={`relative overflow-hidden rounded border focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${
          open ? 'border-text shadow-[0_0_0_1px_var(--text)]' : 'border-border'
        } ${selected ? SELECTED_FRAME : ''}`}
        style={{ width: size, height: size }}
        aria-label={[
          t('View {name}', { name: p.name }),
          p.stack && t('stack of {count} photos', { count: p.stack.count }),
          problemOf(p),
        ]
          .filter(Boolean)
          .join(', ')}
      >
        <div className="absolute inset-0 flex items-center justify-center bg-[var(--placeholder-bg-beige,#F3EBDD)]">
          <OpenThumbnail value={open}>
            <StripImage photo={p} state={edits} />
          </OpenThumbnail>
        </div>
        {problemOf(p) ? <BrokenBadge photo={p} /> : null}
        {selected ? (
          <span className="absolute bottom-1 right-1">
            <SelectMark selected />
          </span>
        ) : null}
        {/* Too small for a button of its own: the menu and Shift + S open it. */}
        {p.stack ? (
          <span className="absolute right-1 top-1 flex">
            <StackBadge stack={p.stack} />
          </span>
        ) : null}
      </button>
      {compact ? null : (
        <div className="mt-1 flex h-4 items-center justify-center gap-1 text-[var(--text-muted,#6B645B)]">
          {p.rating ? (
            <span className="inline-flex items-center gap-0.5 text-[var(--primary,#A56A4A)]">
              <StarIcon filled className="h-3 w-3" />
              {p.rating}
            </span>
          ) : null}
          <PhotoSuggestion photo={p} />
          <PhotoDiscard photo={p} />
          {p.tag !== 'None' ? (
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: COLOR_MAP[p.tag] }}
              title={colorName(p.tag)}
            />
          ) : null}
          {p.picked ? <span className="text-success-text">{t('Pick')}</span> : null}
          {p.rejected ? <span className="text-[var(--danger,#C73A37)]">{t('Reject')}</span> : null}
        </div>
      )}
    </div>
  )
})

/** All photos below the open one. A slider that moves does not draw it. */
const FilmStrip = memo(function FilmStrip({
  items,
  currentPhoto,
  index,
  setIndex,
  selectedIds,
  onSelect,
  onMenu,
  paginatorRef,
  compact,
  savedStateOf,
  resting,
}: {
  items: Photo[]
  currentPhoto: Photo
  index: number
  setIndex: (n: number) => void
  selectedIds?: Set<string>
  onSelect?: (idx: number, options?: GridSelectOptions) => void
  onMenu: (idx: number, event: React.MouseEvent) => void
  paginatorRef?: React.Ref<HTMLDivElement>
  compact: boolean
  /**
   * The edits that it shows. It follows when a slider is released: while one moves, the open photo
   * has the renderer for itself.
   */
  savedStateOf?: (photoId: string) => QuickFixState | null
  /** While somebody crops, it only keeps its room, so that the photo does not move. */
  resting: boolean
}) {
  const canPrev = index > 0
  const canNext = index < items.length - 1
  const THUMB = compact ? 56 : 88
  const stripPadding = compact ? 4 : 12
  const stripStride = THUMB + stripPadding
  const itemsLength = items.length
  const indexRef = useRef(index)
  const itemsLengthRef = useRef(itemsLength)

  useEffect(() => {
    indexRef.current = index
  }, [index])

  useEffect(() => {
    itemsLengthRef.current = itemsLength
  }, [itemsLength])

  const stripNodeRef = useRef<HTMLDivElement | null>(null)
  const [stripEl, setStripEl] = useState<HTMLDivElement | null>(null)
  const setStripRef = useCallback((node: HTMLDivElement | null) => {
    stripNodeRef.current = node
    setStripEl(node)
  }, [])

  const strip = useVisibleRange(stripEl, {
    count: itemsLength,
    stride: stripStride,
    offset: stripPadding,
    horizontal: true,
  })

  const ensureThumbVisible = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      const container = stripNodeRef.current
      const total = itemsLengthRef.current
      if (!container || !total) return
      const targetIndex = indexRef.current
      // The image itself may not exist yet, but its place is known.
      const place = targetIndex * stripStride - container.scrollLeft
      // Who goes through the photos wants to see what comes next, on both sides.
      const ahead = Math.max(
        0,
        Math.min(2 * stripStride, (container.clientWidth - THUMB) / 2 - stripPadding)
      )
      const left = place - ahead
      const right = place + ahead + THUMB + 2 * stripPadding - container.clientWidth
      const distance = left < 0 ? left : right > 0 ? right : 0
      if (!distance) return
      container.scrollTo({
        left: container.scrollLeft + distance,
        behavior: Math.abs(distance) > 2 * container.clientWidth ? 'auto' : behavior,
      })
    },
    [THUMB, stripPadding, stripStride]
  )
  useEffect(() => {
    ensureThumbVisible('smooth')
  }, [index, ensureThumbVisible])

  const prevItemsLengthRef = useRef(itemsLength)
  useEffect(() => {
    if (prevItemsLengthRef.current !== itemsLength) {
      prevItemsLengthRef.current = itemsLength
      ensureThumbVisible('auto')
    }
  }, [itemsLength, ensureThumbVisible])

  useEffect(() => {
    const node = stripEl
    if (!node) return
    ensureThumbVisible('auto')
    if (typeof ResizeObserver === 'undefined') {
      const handleResize = () => ensureThumbVisible('auto')
      window.addEventListener('resize', handleResize)
      return () => window.removeEventListener('resize', handleResize)
    }
    const observer = new ResizeObserver(() => ensureThumbVisible('auto'))
    observer.observe(node)
    return () => observer.disconnect()
  }, [stripEl, ensureThumbVisible])

  const press = useSteady((i: number, { shiftKey, metaKey, ctrlKey }: React.MouseEvent) => {
    if (onSelect) onSelect(i, { shiftKey, metaKey, ctrlKey })
    else setIndex(i)
  })

  return (
    <div
      inert={resting}
      className={`group relative w-full min-w-0 border-t border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] ${resting ? 'opacity-40' : ''}`}
    >
      {items.length > 0 ? (
        <div
          ref={paginatorRef}
          tabIndex={-1}
          role="group"
          aria-label={t('Image paginator')}
          className="pointer-events-none absolute inset-y-0 left-0 right-0 z-10 flex items-center justify-between px-4 opacity-0 transition-opacity duration-150 focus:opacity-100 focus-visible:opacity-100 focus-within:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
        >
          <button
            type="button"
            aria-label={t('Previous photo')}
            title={t('Previous photo')}
            onClick={() => canPrev && setIndex(Math.max(0, index - 1))}
            disabled={!canPrev}
            className="icon-button pointer-events-auto shadow-lg"
          >
            <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t('Next photo')}
            title={t('Next photo')}
            onClick={() => canNext && setIndex(Math.min(items.length - 1, index + 1))}
            disabled={!canNext}
            className="icon-button pointer-events-auto shadow-lg"
          >
            <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div
        ref={setStripRef}
        className={compact ? 'no-scrollbar overflow-x-auto p-1' : 'thumb-strip min-w-0'}
      >
        {items.length === 0 ? (
          <div className="h-full grid place-items-center">
            <RawPlaceholderFrame
              ratio="3x2"
              className="w-[220px] h-[132px] rounded-lg border border-[var(--border,#E1D3B9)]"
              title={t('Placeholder image')}
            />
          </div>
        ) : (
          <div
            className={`flex items-end ${compact ? 'gap-1' : 'gap-3'}`}
            style={{
              width: itemsLength * stripStride + (compact ? 0 : 12),
              paddingLeft: strip.start * stripStride,
            }}
          >
            {items.slice(strip.start, strip.end).map((p, offset) => {
              const i = strip.start + offset
              return (
                <StripPhoto
                  key={p.id}
                  photo={i === index ? currentPhoto : p}
                  edits={savedStateOf?.(p.id)}
                  index={i}
                  size={THUMB}
                  open={i === index}
                  // On a phone, the selection only follows the photo that is shown.
                  selected={compact || !onSelect ? undefined : Boolean(selectedIds?.has(p.id))}
                  compact={compact}
                  onPress={press}
                  onMenu={onMenu}
                />
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
})

export function DetailView({
  clientMarks,
  items,
  currentPhoto,
  index,
  setIndex,
  className = '',
  selectedIds,
  onSelect,
  onMenu,
  paginatorRef,
  zoom = 1,
  minZoom = 1,
  maxZoom: usualMaxZoom = 4,
  zoomStep = 1.2,
  assetDimensions,
  onZoomChange,
  showFilmstrip = true,
  enableSwipeNavigation = false,
  cropDraft,
  onCropDraftChange,
  local,
  lines,
  gridShown = false,
  photoRatio,
  quickFixState,
  savedStateOf,
  adjusting = false,
  judgesDetail = false,
  editing = false,
  compact = false,
  photoOnly = false,
  onPhotoOnlyChange,
  split = false,
  aids,
  onToggleAid,
}: {
  clientMarks?: ((width: number, height: number) => React.ReactNode) | null
  items: Photo[]
  /** The open photo may have a smaller preview while saving mobile data. */
  currentPhoto?: Photo | null
  index: number
  setIndex: (n: number) => void
  className?: string
  selectedIds?: Set<string>
  onSelect?: (idx: number, options?: GridSelectOptions) => void
  onMenu?: (idx: number, event: React.MouseEvent) => void
  paginatorRef?: React.Ref<HTMLDivElement>
  zoom?: number
  minZoom?: number
  maxZoom?: number
  zoomStep?: number
  assetDimensions?: { width: number; height: number } | null
  onZoomChange?: React.Dispatch<React.SetStateAction<number>>
  showFilmstrip?: boolean
  enableSwipeNavigation?: boolean
  /** Shows the whole photo with this frame on it. */
  cropDraft?: CropDraft | null
  onCropDraftChange?: (draft: CropDraft) => void
  /** The mask or repair that is being worked on. */
  local?: LocalEdits | null
  /** Lines that straighten the photo. It is shown whole while they are changed. */
  lines?: LineTool | null
  /** Straight lines over the photo, to compare edges with. */
  gridShown?: boolean
  /** Width by height of the photo without its crop. */
  photoRatio?: number | null
  quickFixState?: QuickFixState | null
  /**
   * The edits that the filmstrip shows. It follows when a slider is released: while one moves,
   * the open photo has the renderer for itself.
   */
  savedStateOf?: (photoId: string) => QuickFixState | null
  /** A slider is moving, so speed matters more than detail. */
  adjusting?: boolean
  /** The slider changes what only all pixels of the photo show, such as its grain. */
  judgesDetail?: boolean
  /** The sliders are on the screen. */
  editing?: boolean
  compact?: boolean
  /** Everything but the photo is hidden. A tap changes that. */
  photoOnly?: boolean
  onPhotoOnlyChange?: (photoOnly: boolean) => void
  /** Shows the photo without edits beside the edited one. */
  split?: boolean
  aids?: PhotoAids
  /** Without it, the histogram is not on the photo. */
  onToggleAid?: (aid: keyof PhotoAids) => void
}) {
  const singleTap = useSingleTap(() => onPhotoOnlyChange?.(!photoOnly))
  // The strip is only drawn again for what it shows.
  const selectInStrip = useSteady((idx: number, options?: GridSelectOptions) =>
    onSelect?.(idx, options)
  )
  const openMenu = useSteady((idx: number, event: React.MouseEvent) => onMenu?.(idx, event))
  const cur = currentPhoto ?? items[index]
  const cropModeActive = Boolean(cropDraft)
  const canPrev = index > 0
  const canNext = index < items.length - 1
  const itemsLength = items.length
  const indexRef = useRef(index)
  const itemsLengthRef = useRef(itemsLength)

  useEffect(() => {
    indexRef.current = index
  }, [index])

  useEffect(() => {
    itemsLengthRef.current = itemsLength
  }, [itemsLength])

  const rootClass = ['grid', 'h-full', 'w-full', 'min-h-0', 'min-w-0', className]
    .filter(Boolean)
    .join(' ')
  const viewerRef = useRef<HTMLDivElement | null>(null)
  const dragStateRef = useRef<{ pointerId: number | null; lastX: number; lastY: number } | null>(
    null
  )
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const finished = finishedSize(assetDimensions, quickFixState?.crop)
  /** Every pixel of the photo is one of the screen. Null while the size is not known. */
  const realZoom =
    finished && containerSize.width && containerSize.height
      ? Math.max(finished.width / containerSize.width, finished.height / containerSize.height) /
        window.devicePixelRatio
      : null
  const maxZoom = Math.max(usualMaxZoom, realZoom ?? 1)
  /** Where a double click and `Z` lead, unless the photo is zoomed already. */
  const closeZoom = realZoom && realZoom > minZoom * 1.05 ? realZoom : 2.5
  const clampZoomValue = useCallback(
    (value: number) => {
      if (!Number.isFinite(value)) return minZoom
      return Math.min(maxZoom, Math.max(minZoom, value))
    },
    [minZoom, maxZoom]
  )

  const wantedZoom = cropModeActive ? 1 : clampZoomValue(zoom)
  const zoomValue = cropModeActive ? 1 : snappedZoom(wantedZoom, realZoom)
  const trackRef = useRef<HTMLDivElement>(null)
  const { swiping, ...swipe } = useSwipeTrack({
    trackRef,
    photoId: cur?.id,
    hasPrevious: canPrev,
    hasNext: canNext,
    onStep: (delta) =>
      setIndex(Math.min(itemsLengthRef.current - 1, Math.max(0, indexRef.current + delta))),
  })
  /** A finger works on the photo instead of moving it. */
  const working = Boolean(local?.tool || lines?.active) && !cropModeActive
  const swipeable = enableSwipeNavigation && zoomValue <= 1 && !cropModeActive && !working

  useEffect(() => {
    const node = viewerRef.current
    if (!node) return
    if (typeof ResizeObserver === 'undefined') {
      const rect = node.getBoundingClientRect()
      setContainerSize({ width: rect.width, height: rect.height })
      return
    }
    const observer = new ResizeObserver((entries) => {
      if (!entries.length) return
      const entry = entries[0]
      setContainerSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [cur ? cur.id : null])

  const fallbackRatio = useMemo(() => {
    if (!cur?.placeholderRatio) return 1
    const parts = String(cur.placeholderRatio)
      .split('x')
      .map((part) => Number(part))
    if (
      parts.length === 2 &&
      Number.isFinite(parts[0]) &&
      Number.isFinite(parts[1]) &&
      parts[1] !== 0
    ) {
      return Math.abs(parts[0] / parts[1])
    }
    return 1
  }, [cur?.placeholderRatio])

  // The decoded image knows its real ratio; the placeholder ratio is only a guess.
  const [loadedRatio, setLoadedRatio] = useState<{
    id: string
    ratio: number
    width: number
  } | null>(null)

  const cropPhotoRatio = cropDraft?.photoRatio
  const [finishedWidth, finishedHeight] = [finished?.width ?? 0, finished?.height ?? 0]
  const detailAspectRatio = useMemo(() => {
    if (cropPhotoRatio) return cropPhotoRatio
    if (loadedRatio && loadedRatio.id === cur?.id)
      return exactRatio(loadedRatio.ratio, { width: finishedWidth, height: finishedHeight })
    const width = assetDimensions?.width
    const height = assetDimensions?.height
    if (Number.isFinite(width) && Number.isFinite(height) && width && height) {
      const ratio = width / height
      if (ratio > 0) return ratio
    }
    return fallbackRatio || 1
  }, [
    assetDimensions?.width,
    assetDimensions?.height,
    cropPhotoRatio,
    cur?.id,
    fallbackRatio,
    finishedHeight,
    finishedWidth,
    loadedRatio,
  ])
  const baseSize = useMemo(() => {
    if (!containerSize.width || !containerSize.height) return { width: 0, height: 0 }
    const ratio = detailAspectRatio || 1
    const containerRatio = containerSize.width / containerSize.height || 1
    if (ratio >= containerRatio) {
      const width = containerSize.width
      const height = ratio ? width / ratio : containerSize.height
      return { width, height }
    }
    const height = containerSize.height
    const width = height * ratio
    return { width, height }
  }, [containerSize.width, containerSize.height, detailAspectRatio])
  const scaledWidth = baseSize.width * zoomValue
  const scaledHeight = baseSize.height * zoomValue
  const maxOffsetX = Math.max(0, (scaledWidth - containerSize.width) / 2)
  const maxOffsetY = Math.max(0, (scaledHeight - containerSize.height) / 2)

  const clampPanValue = useCallback(
    (value: number, axis: 'x' | 'y') => {
      const limit = axis === 'x' ? maxOffsetX : maxOffsetY
      if (!Number.isFinite(value) || limit <= 0) return 0
      return Math.min(limit, Math.max(-limit, value))
    },
    [maxOffsetX, maxOffsetY]
  )

  const clampPanState = useCallback(
    (next: { x: number; y: number }) => ({
      x: clampPanValue(next.x, 'x'),
      y: clampPanValue(next.y, 'y'),
    }),
    [clampPanValue]
  )

  // `pan` is a dependency because zooming may move the photo too far. The state stays the
  // same object if there is nothing to correct.
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- before the screen shows it
    setPan((prev) => {
      const next = clampPanState(prev)
      return next.x === prev.x && next.y === prev.y ? prev : next
    })
  }, [clampPanState, pan])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPan({ x: 0, y: 0 })
    dragStateRef.current = null
    setIsDragging(false)
  }, [cur?.id])

  // Several events can arrive before the next render.
  const zoomRef = useRef(zoomValue)
  useLayoutEffect(() => {
    zoomRef.current = wantedZoom
  }, [wantedZoom])
  /** Zooms and moves the photo so that what was at `from` is at `to`, on the screen. */
  const zoomTo = useCallback(
    (value: number, from?: Point, to: Point | undefined = from) => {
      const box = viewerRef.current?.getBoundingClientRect()
      if (!onZoomChange || !box) return
      const next = clampZoomValue(value)
      const factor = next / zoomRef.current
      zoomRef.current = next
      const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      const start = from ?? middle
      const end = to ?? middle
      // Kept inside of the photo once its new size is known.
      setPan((prev) => ({
        x: end.x - middle.x - (start.x - middle.x - prev.x) * factor,
        y: end.y - middle.y - (start.y - middle.y - prev.y) * factor,
      }))
      onZoomChange(next)
    },
    [clampZoomValue, onZoomChange]
  )

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || cropModeActive || working || zoomValue <= 1) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      dragStateRef.current = {
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
      }
      setIsDragging(true)
    },
    [cropModeActive, working, zoomValue]
  )

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (cropModeActive) return
      const state = dragStateRef.current
      if (!state || state.pointerId !== event.pointerId) return
      event.preventDefault()
      const dx = event.clientX - state.lastX
      const dy = event.clientY - state.lastY
      state.lastX = event.clientX
      state.lastY = event.clientY
      setPan((prev) => clampPanState({ x: prev.x + dx, y: prev.y + dy }))
    },
    [clampPanState, cropModeActive]
  )

  const endPointerInteraction = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== event.pointerId) return
    dragStateRef.current = null
    setIsDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }, [])

  // Pinch to zoom and double tap, for touch only.
  const pinchPointersRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ distance: number; zoom: number; middle: Point } | null>(null)
  const [pinching, setPinching] = useState(false)
  const byMouse = useRef(false)
  const lastTapRef = useRef({ time: 0, x: 0, y: 0 })
  const touchStartRef = useRef<Point>({ x: 0, y: 0 })
  const fingers = () => {
    const [a, b] = Array.from(pinchPointersRef.current.values())
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    }
  }
  const handleTouchDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch' || !onZoomChange || cropModeActive) return
    singleTap.cancel()
    touchStartRef.current = { x: event.clientX, y: event.clientY }
    pinchPointersRef.current.set(event.pointerId, touchStartRef.current)
    if (pinchPointersRef.current.size === 2) {
      pinchRef.current = { ...fingers(), zoom: zoomValue }
      setPinching(true)
      swipe.cancel()
      dragStateRef.current = null
    }
  }
  const handleTouchMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pinchPointersRef.current.has(event.pointerId)) return
    pinchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const pinch = pinchRef.current
    if (!pinch || !pinch.distance || pinchPointersRef.current.size !== 2) return
    const { distance, middle } = fingers()
    zoomTo((pinch.zoom * distance) / pinch.distance, pinch.middle, middle)
    pinch.middle = middle
  }
  const handleTouchEnd = (event: React.PointerEvent<HTMLDivElement>, released: boolean) => {
    if (!pinchPointersRef.current.delete(event.pointerId)) return
    if (pinchRef.current) {
      if (!pinchPointersRef.current.size) {
        pinchRef.current = null
        setPinching(false)
      }
      return
    }
    const tap = { time: event.timeStamp, x: event.clientX, y: event.clientY }
    const distance = (from: Point) => Math.hypot(tap.x - from.x, tap.y - from.y)
    // Moving the photo is no tap.
    if (!released || working || !onZoomChange || distance(touchStartRef.current) > 10) return
    const last = lastTapRef.current
    if (tap.time - last.time < DOUBLE_TAP_MS && distance(last) < 40) {
      lastTapRef.current = { time: 0, x: 0, y: 0 }
      zoomTo(zoomValue > minZoom ? minZoom : closeZoom, tap)
    } else {
      lastTapRef.current = tap
      singleTap.tapped()
    }
  }

  useEffect(() => {
    if (!onZoomChange || cropModeActive || !cur || cur.type === 'VIDEO') return
    const pressKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const now = zoomRef.current
      let next: number
      if (event.key === '+' || event.key === '=') next = now * zoomStep
      else if (event.key === '-') next = now / zoomStep
      else if (event.key === 'z') next = now > minZoom + 0.001 ? minZoom : closeZoom
      else return
      if (isTyping(event.target) || coversPhotos()) return
      zoomTo(next)
      event.preventDefault()
    }
    window.addEventListener('keydown', pressKey)
    return () => window.removeEventListener('keydown', pressKey)
  }, [closeZoom, cropModeActive, cur, minZoom, onZoomChange, zoomStep, zoomTo])

  const interactionCursor =
    cropModeActive || zoomValue <= 1 ? 'default' : isDragging ? 'grabbing' : 'grab'
  // Not `onWheel`, which cannot keep the browser from zooming the whole page.
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !onZoomChange || cropModeActive) return
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      const step = event.deltaY < 0 ? zoomStep : 1 / zoomStep
      // Two fingers on a trackpad send many small steps.
      const small = event.ctrlKey && Math.abs(event.deltaY) < 20
      const next = zoomRef.current * (small ? Math.exp(-event.deltaY / 100) : step)
      if (clampZoomValue(next) !== zoomRef.current)
        zoomTo(next, { x: event.clientX, y: event.clientY })
    }
    viewer.addEventListener('wheel', handleWheel, { passive: false })
    return () => viewer.removeEventListener('wheel', handleWheel)
  }, [clampZoomValue, cropModeActive, cur?.id, onZoomChange, zoomStep, zoomTo])

  /** Fingers draw, zoom or swipe here, and never scroll the page. */
  const takesTouch = compact || cropModeActive || working || zoomValue > 1 || enableSwipeNavigation
  // For Chromium, a tap shortly after a stroke belongs to it, wherever it is: a button beside the
  // photo would get no click. Not so if the page takes the stroke. React cannot do that.
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !takesTouch) return
    const take = (event: TouchEvent) => event.preventDefault()
    viewer.addEventListener('touchmove', take, { passive: false })
    return () => viewer.removeEventListener('touchmove', take)
  }, [cur?.id, takesTouch])

  // The server applies the camera profile, everything else happens here.
  const developedSrc = cur ? developedPreview(cur, quickFixState) : null

  // Calculate worker asset for DetailView
  const workerAsset = useMemo(() => {
    if (!cur || cur.type === 'VIDEO') return null
    return {
      id: cur.id,
      preview_url: developedSrc,
      thumb_url: cur.thumbSrc,
      // Profiles are developed by the server, which has no small file of them yet.
      small_url: developedSrc === (cur.previewSrc ?? null) ? cur.thumbSrc : null,
    }
  }, [cur, developedSrc])

  // Use the renderer hook
  // Convert state to payload format expected by the worker
  const linesActive = Boolean(lines?.active) && !cropModeActive
  // With a perspective, turning can bring parts into the frame that were outside of it. Without
  // one there are none, and the browser turns the photo faster.
  const turnedBy = cropDraft?.geometry ? 0 - cropDraft.angle : 0
  const quickFixPayload = useMemo(() => {
    if (!quickFixState) return null
    // While cropping, the frame shows on the whole photo.
    const { crop } = quickFixState
    if (cropModeActive) return renderedPayload({ ...quickFixState, crop: wholePhoto(turnedBy) })
    if (linesActive) return renderedPayload({ ...quickFixState, crop: wholePhoto(crop.rotation) })
    return renderedPayload(quickFixState)
  }, [cropModeActive, linesActive, quickFixState, turnedBy])

  const crop = quickFixState?.crop
  const geometry = quickFixState?.geometry
  const photoMap = useMemo(
    () =>
      photoRatio && crop && geometry && !cropModeActive
        ? createPhotoMap(crop, geometry, photoRatio)
        : null,
    [crop, cropModeActive, geometry, photoRatio]
  )

  const filmEdits = useContext(FilmEditsContext)
  // They are made before the user swipes.
  useFilmThumb(items[index - 1]?.id, items[index - 1]?.thumbSrc ?? undefined)
  useFilmThumb(items[index + 1]?.id, items[index + 1]?.thumbSrc ?? undefined)
  const { rendered: newest, error: renderError } = useQuickFixRenderer(
    workerAsset,
    cur ? quickFixPayload : null,
    adjusting,
    editing
  )
  const rendered = cropModeActive && newest && !showsWhole(newest.adjustments) ? null : newest
  /** The angle that the browser still has to turn the photo by. */
  const angleLeft = cropDraft ? cropDraft.angle + (rendered?.adjustments.crop?.rotation ?? 0) : 0
  /** Leads to the photo as it is on the screen now, which is behind the newest edits. */
  const lineMap = useMemo(() => {
    if (!linesActive || !photoRatio) return null
    if (!rendered) return quickFixPayload ? null : createPhotoMap(NO_CROP, NO_GEOMETRY, photoRatio)
    if (!showsWhole(rendered.adjustments)) return null
    const shown = geometryFromPayload(rendered.adjustments)
    // Lines belong to the photo after the correction of its lens.
    return createPhotoMap(
      cropFromPayload(rendered.adjustments.crop),
      { ...shown, distortionK1: 0, distortionK2: 0 },
      photoRatio
    )
  }, [linesActive, photoRatio, quickFixPayload, rendered])

  // Sliders make a new state all the time, but rarely change what the original needs.
  const splitShown = split && !cropModeActive && !working && Boolean(quickFixState)
  const originalState = splitShown && quickFixState ? withoutLook(quickFixState) : null
  const originalPayloadText = JSON.stringify(originalState && renderedPayload(originalState))
  const originalPayload = useMemo(() => JSON.parse(originalPayloadText), [originalPayloadText])
  const originalSrc = cur && originalState ? developedPreview(cur, originalState) : null
  const originalAsset = useMemo(
    () => (cur?.id && originalSrc ? { id: cur.id, preview_url: originalSrc } : null),
    [cur?.id, originalSrc]
  )
  const { rendered: original } = useQuickFixRenderer(originalAsset, originalPayload)

  const aidsShown = Boolean(aids && cur) && !cropModeActive && !photoOnly
  const inPanel = Boolean(aids && cur && editing) && !photoOnly
  const shownPixels = useShownPixels(
    rendered?.image ?? null,
    // Until the first render is there, the pixels would be those of the original.
    quickFixPayload ? null : developedSrc,
    inPanel ||
      (aidsShown && Boolean(aids?.histogram || aids?.clipping)) ||
      Boolean(local?.showFaint) ||
      linesActive,
    cur?.id
  )
  useEffect(() => {
    // Also while cropping: the histogram in the panel stays, so that nothing below it moves.
    tellShownPixels(cur && inPanel ? { image: shownPixels } : null)
  }, [cur, inPanel, shownPixels])
  useEffect(() => () => tellShownPixels(null), [])

  const [loadsSharp, setLoadsSharp] = useState(false)
  const canZoom = Boolean(cur && onZoomChange && realZoom) && !cropModeActive
  const showsPixels = realZoom !== null && zoomValue > realZoom * 0.98
  useEffect(() => {
    tellPhotoZoom(
      canZoom && realZoom
        ? {
            showsPixels,
            loading: loadsSharp,
            show: (pixels) => zoomTo(pixels ? realZoom : minZoom),
          }
        : null
    )
  }, [canZoom, loadsSharp, minZoom, realZoom, showsPixels, zoomTo])
  useEffect(() => () => tellPhotoZoom(null), [])

  const unreadable = useUnreadable(cur?.thumbSrc)
  const history = useContext(ImageHistory)
  const detailImage = useMemo(() => {
    if (!cur) return null
    if (unreadable) return <BrokenPhoto large codes={cur.metadataWarnings} />

    if (rendered) return <RenderedImage image={rendered.image} alt={cur.name} />

    const displaySrc = developedSrc || cur.thumbSrc
    // A negative would only flash until the photo is developed.
    const waiting = Boolean(quickFixState?.film) && !renderError
    const thumb = waiting ? finishedThumb(cur.thumbSrc ?? undefined, quickFixState!) : null
    if (displaySrc) {
      return (
        <LargePhoto
          // A new element per photo, so the old one never lingers while loading.
          key={cur.id}
          photoId={cur.id}
          src={displaySrc}
          alt={cur.name}
          draggable={false}
          decoding="async"
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget
            if (naturalWidth && naturalHeight) {
              setLoadedRatio({
                id: cur.id,
                ratio: naturalWidth / naturalHeight,
                width: naturalWidth,
              })
            }
          }}
          onError={() => void pictureFailed(displaySrc)}
          // The image of the grid is already cached and holds the place meanwhile.
          style={
            {
              backgroundImage: waiting
                ? thumb && `url("${thumb}")`
                : cur.thumbSrc && `url("${cachedThumb(cur, history)}")`,
            } as React.CSSProperties
          }
          className={`pointer-events-none h-full w-full select-none bg-contain bg-center bg-no-repeat ${waiting ? 'object-none [object-position:-9999px]' : 'object-contain'}`}
        />
      )
    }

    if (isBroken(cur) || isNotUploaded(cur))
      return <BrokenPhoto large codes={cur.metadataWarnings} />

    return (
      <div className="pointer-events-none">
        <PendingPhoto name={cur.name || t('Photo')} large />
      </div>
    )
  }, [cur, developedSrc, quickFixState, renderError, rendered, unreadable, history])

  // Neighbours are loaded ahead, so moving to the next photo is instant. The photo
  // itself comes first.
  const currentLoaded = Boolean(cur) && loadedRatio?.id === cur?.id
  usePreviewNeighbours(currentLoaded, items[index + 1]?.previewSrc, items[index - 1]?.previewSrc)

  useEffect(() => {
    if (!rendered) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadedRatio((prev) => {
      const ratio = rendered.image.width / rendered.image.height
      // Rounded sizes of a draft must not make the photo jump.
      if (prev?.id === rendered.assetId && Math.abs(prev.ratio / ratio - 1) < 0.004) return prev
      return { id: rendered.assetId, ratio, width: rendered.image.width }
    })
  }, [rendered])
  const origin = useOrigin(viewerRef)
  /** A magnified photo begins at a whole pixel of the screen, or it would be blurred. */
  const shownAt = (value: number, space: number, size: number, start: number) => {
    const edge = (space - size) / 2
    return zoomValue > 1 ? onPixel(edge + value, start) - edge : value
  }
  const shownPan = {
    x: shownAt(pan.x, containerSize.width, scaledWidth, origin.x),
    y: shownAt(pan.y, containerSize.height, scaledHeight, origin.y),
  }
  // The part of the photo that is on the screen, as fractions of the photo.
  const shownWidth = scaledWidth ? Math.min(1, containerSize.width / scaledWidth) : 1
  const shownHeight = scaledHeight ? Math.min(1, containerSize.height / scaledHeight) : 1
  const visiblePart = {
    x: scaledWidth ? (1 - shownWidth) / 2 - shownPan.x / scaledWidth : 0,
    y: scaledHeight ? (1 - shownHeight) / 2 - shownPan.y / scaledHeight : 0,
    width: shownWidth,
    height: shownHeight,
  }

  /** Where the photo is in the viewer, for what lies on it without being scaled. */
  const photoBox = {
    left: containerSize.width / 2 + shownPan.x - scaledWidth / 2,
    top: containerSize.height / 2 + shownPan.y - scaledHeight / 2,
    width: scaledWidth,
    height: scaledHeight,
  }

  const isRaw = cur?.type === 'RAW' && !cur.onPhone
  const sharpAdjustments = useMemo(() => {
    const development = isRaw ? developmentOf(quickFixState) : null
    return development ? { ...quickFixPayload, ...development } : quickFixPayload
  }, [isRaw, quickFixState, quickFixPayload])
  const previewWidth = rendered?.image.width ?? (currentLoaded ? (loadedRatio?.width ?? 0) : 0)
  /** The preview of a small photo has all of its pixels, and shows them one by one. */
  const previewIsExact =
    zoomValue === realZoom && previewWidth > 0 && previewWidth === finishedWidth
  // The phone decodes the original directly. Never cover an edit, even while its render is pending.
  const canShowOriginal =
    !cur?.onPhone ||
    (cur.type === 'JPEG' &&
      !cur.turn &&
      !cur.hasEdits &&
      !sharpAdjustments &&
      !working &&
      !splitShown &&
      !adjusting &&
      canReadPhonePart(cur.id, cur.name, developedSrc))
  const sharp = useSharpPart({
    assetId: cur?.id,
    loadPart: cur?.onPhone ? fetchPhonePart : undefined,
    previewUrl: developedSrc,
    previewWidth,
    adjustments: sharpAdjustments,
    visible: visiblePart,
    photoWidth: scaledWidth * window.devicePixelRatio,
    photoHeight: scaledHeight * window.devicePixelRatio,
    fullWidth: finishedWidth,
    held: adjusting,
    enabled:
      !cropModeActive &&
      // Each picture costs the server up to seconds, so others wait for the release.
      (!adjusting || judgesDetail) &&
      !rendered?.first &&
      canShowOriginal &&
      zoomValue > 1 &&
      Math.max(assetDimensions?.width ?? 0, assetDimensions?.height ?? 0) > PREVIEW_LONG_EDGE,
    onLoading: setLoadsSharp,
  })

  const gridTemplateRows = showFilmstrip ? 'minmax(0,1fr) auto' : 'minmax(0,1fr)'

  return (
    <div className={rootClass} style={{ gridTemplateRows }}>
      <div className="relative min-h-0 min-w-0 overflow-hidden">
        {cur?.type === 'VIDEO' ? (
          <div className="absolute inset-0" onContextMenu={(event) => onMenu?.(index, event)}>
            <VideoPlayer
              key={cur.id}
              assetId={cur.id}
              name={cur.name}
              poster={cur.previewSrc}
              onPhone={cur.onPhone}
              onPrevious={compact && canPrev ? () => setIndex(index - 1) : undefined}
              onNext={compact && canNext ? () => setIndex(index + 1) : undefined}
            />
          </div>
        ) : cur ? (
          <>
            <div
              className={`absolute inset-0 ${photoOnly ? 'bg-black' : 'bg-[var(--photo-ground)]'} ${compact || photoOnly ? (cropModeActive ? 'p-6' : '') : 'p-4'}`}
            >
              <div
                ref={viewerRef}
                // The handles may reach over the edge of the photo.
                className={`relative h-full w-full ${cropModeActive ? '' : 'overflow-hidden'}`}
              >
                <div
                  className="absolute inset-0"
                  onContextMenu={(event) => onMenu?.(index, event)}
                  style={{
                    cursor: interactionCursor,
                    touchAction: takesTouch ? 'none' : 'auto',
                  }}
                  onDoubleClick={(event) => {
                    // A finger has a double tap of its own.
                    if (!byMouse.current || working || cropModeActive) return
                    zoomTo(zoomValue > minZoom ? minZoom : closeZoom, {
                      x: event.clientX,
                      y: event.clientY,
                    })
                  }}
                  onPointerDown={(event) => {
                    byMouse.current = event.pointerType !== 'touch'
                    handleTouchDown(event)
                    if (pinchRef.current) return
                    handlePointerDown(event)
                    if (swipeable)
                      swipe.start({ x: event.clientX, y: event.clientY }, event.timeStamp)
                  }}
                  onPointerMove={(event) => {
                    handleTouchMove(event)
                    if (pinchRef.current) return
                    handlePointerMove(event)
                    if (swipeable)
                      swipe.move({ x: event.clientX, y: event.clientY }, event.timeStamp)
                  }}
                  onPointerUp={(event) => {
                    handleTouchEnd(event, true)
                    swipe.end({ x: event.clientX, y: event.clientY }, event.timeStamp)
                    endPointerInteraction(event)
                  }}
                  onPointerLeave={(event) => {
                    handleTouchEnd(event, false)
                    endPointerInteraction(event)
                    swipe.cancel()
                  }}
                  onPointerCancel={(event) => {
                    handleTouchEnd(event, false)
                    endPointerInteraction(event)
                    swipe.cancel()
                  }}
                >
                  <div ref={trackRef} className="absolute inset-0">
                    <div
                      key={cur.id}
                      className="absolute left-1/2 top-1/2"
                      style={{
                        width: baseSize.width || undefined,
                        height: baseSize.height || undefined,
                        transform: `translate(-50%, -50%) translate3d(${shownPan.x}px, ${shownPan.y}px, 0) scale(${zoomValue})`,
                        imageRendering: previewIsExact ? 'pixelated' : undefined,
                        transition: isDragging || pinching ? 'none' : 'transform 120ms ease-out',
                      }}
                    >
                      <div className="relative h-full w-full">
                        <div className="pointer-events-none absolute inset-0 overflow-hidden">
                          <div
                            className="h-full w-full"
                            style={cropDraft ? { transform: `rotate(${angleLeft}deg)` } : undefined}
                          >
                            {detailImage}
                          </div>
                        </div>
                        {cropDraft && onCropDraftChange && baseSize.width && baseSize.height ? (
                          <CropFrame
                            width={baseSize.width}
                            height={baseSize.height}
                            draft={cropDraft}
                            onChange={(frame) => onCropDraftChange({ ...cropDraft, frame })}
                          />
                        ) : null}
                      </div>
                    </div>
                    {sharp ? (
                      // Not inside of the scaled element, where some browsers blur it.
                      <img
                        src={sharp.url}
                        alt=""
                        draggable={false}
                        data-testid="sharp-part"
                        className="pointer-events-none absolute max-w-none select-none"
                        style={{
                          ...boxOfPart(sharp, photoBox, origin),
                          transition:
                            isDragging || pinching
                              ? 'none'
                              : ['left', 'top', 'width', 'height']
                                  .map((name) => `${name} 120ms ease-out`)
                                  .join(', '),
                        }}
                      />
                    ) : null}
                    {shownPixels && aidsShown && aids?.clipping && scaledWidth ? (
                      <div className="pointer-events-none absolute" style={photoBox}>
                        <ClippingShade image={shownPixels} />
                      </div>
                    ) : null}
                    {shownPixels && local?.showFaint && scaledWidth ? (
                      <div className="pointer-events-none absolute" style={photoBox}>
                        <FaintSpotsView image={shownPixels} />
                      </div>
                    ) : null}
                    {splitShown &&
                    scaledWidth &&
                    (original || (originalSrc && !originalPayload)) ? (
                      <SplitView
                        key={`split-${cur.id}`}
                        photo={photoBox}
                        viewerWidth={containerSize.width}
                      >
                        {original ? (
                          <RenderedImage image={original.image} alt={t('Without edits')} />
                        ) : (
                          <img
                            src={originalSrc!}
                            alt={t('Without edits')}
                            draggable={false}
                            className="h-full w-full select-none"
                          />
                        )}
                      </SplitView>
                    ) : null}
                    {clientMarks &&
                    !photoOnly &&
                    !cropModeActive &&
                    !linesActive &&
                    !adjusting &&
                    scaledWidth ? (
                      <div
                        className="pointer-events-none absolute overflow-hidden"
                        style={photoBox}
                        inert={working}
                      >
                        {clientMarks(scaledWidth, scaledHeight)}
                      </div>
                    ) : null}
                    {gridShown && !cropModeActive && scaledWidth ? (
                      <div className="pointer-events-none absolute" style={photoBox}>
                        <PhotoGrid width={scaledWidth} height={scaledHeight} />
                      </div>
                    ) : null}
                    {lines && lineMap && photoRatio && scaledWidth ? (
                      <div className="absolute" style={photoBox}>
                        <LinesOnPhoto
                          key={cur.id}
                          tool={lines}
                          map={lineMap}
                          width={scaledWidth}
                          height={scaledHeight}
                          crop={visibleRect(crop ?? NO_CROP, photoRatio)}
                          image={shownPixels}
                        />
                      </div>
                    ) : null}
                    {local &&
                    !linesActive &&
                    photoMap &&
                    quickFixState &&
                    scaledWidth &&
                    workerAsset?.preview_url ? (
                      // Not scaled, so that handles keep their size.
                      <div className="absolute" style={photoBox}>
                        <PhotoToolOverlay
                          key={cur.id}
                          width={scaledWidth}
                          height={scaledHeight}
                          map={photoMap}
                          state={quickFixState}
                          adjustments={quickFixPayload}
                          source={{ url: workerAsset.preview_url, assetId: cur.id }}
                          local={local}
                          viewer={{
                            left: -photoBox.left,
                            top: -photoBox.top,
                            right: containerSize.width - photoBox.left,
                            bottom: containerSize.height - photoBox.top,
                          }}
                          adjusting={adjusting && !working}
                        />
                      </div>
                    ) : null}
                    {swiping ? (
                      <SwipeNeighbours
                        previous={swipeNeighbour(
                          history,
                          items[index - 1],
                          filmEdits?.(items[index - 1]?.id)
                        )}
                        next={swipeNeighbour(
                          history,
                          items[index + 1],
                          filmEdits?.(items[index + 1]?.id)
                        )}
                      />
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
            {aidsShown && aids && onToggleAid ? (
              <PhotoTonesPanel
                image={shownPixels}
                aids={aids}
                onToggle={onToggleAid}
                compact={compact}
                withButton={!(compact && editing)}
              />
            ) : null}
            {workerAsset && quickFixPayload && !newest && !renderError && !unreadable ? (
              <EditsComing key={cur.id} />
            ) : null}
            {/* It would lie on the ends of lines. The wheel and the keys still zoom. */}
            {compact || cropModeActive || linesActive || !onZoomChange ? null : (
              <ZoomControls
                zoom={zoomValue}
                minZoom={minZoom}
                maxZoom={maxZoom}
                realZoom={realZoom}
                closeZoom={closeZoom}
                step={zoomStep}
                onZoom={(next) => zoomTo(next)}
                visible={visiblePart}
                onMove={(x, y) =>
                  setPan(clampPanState({ x: (0.5 - x) * scaledWidth, y: (0.5 - y) * scaledHeight }))
                }
                ratio={detailAspectRatio}
                photoOnly={photoOnly}
                onPhotoOnlyChange={onPhotoOnlyChange}
              >
                {detailImage}
              </ZoomControls>
            )}
          </>
        ) : (
          <div className="absolute inset-0 grid place-items-center">
            <RawPlaceholderFrame
              ratio="16x9"
              className="w-[380px] h-[240px] rounded-xl border border-[var(--border,#E1D3B9)]"
              title={t('Placeholder image')}
            />
          </div>
        )}
      </div>

      {showFilmstrip ? (
        <FilmStrip
          items={items}
          currentPhoto={cur}
          index={index}
          setIndex={setIndex}
          selectedIds={compact ? undefined : selectedIds}
          onSelect={onSelect && selectInStrip}
          onMenu={openMenu}
          paginatorRef={paginatorRef}
          compact={compact}
          savedStateOf={savedStateOf}
          resting={cropModeActive}
        />
      ) : null}
    </div>
  )
}

export const ThumbContent = memo(function ThumbContent({
  p,
  place,
}: {
  p: Photo
  place?: PhotoPlace
}) {
  return (
    <div className="pointer-events-none absolute top-1 left-1 flex items-center gap-1 text-[11px]">
      {/* Most photos are JPEG files, so only the others are named. */}
      {typeLabel(p) === 'JPEG' ? null : (
        <span className="px-1 py-0.5 rounded border border-[var(--border,#E1D3B9)] bg-[var(--surface-frosted,#F8F0E4)]">
          {typeLabel(p)}
        </span>
      )}
      {p.onPhone ? (
        <span className="px-1 py-0.5 rounded border border-[var(--border,#E1D3B9)] bg-[var(--surface-frosted,#F8F0E4)]">
          {t('On phone')}
        </span>
      ) : null}
      {p.hasEdits ? (
        <span
          className="px-1 py-0.5 rounded border border-[var(--border,#E1D3B9)] bg-[var(--surface-frosted,#F8F0E4)]"
          title={t('Has adjustments')}
        >
          ±
        </span>
      ) : null}
      {place ? (
        <span className="badge badge--photo">
          <PlaceSign place={place} />
        </span>
      ) : null}
    </div>
  )
})

/** Name and rating of a photo. The bar below the grid changes them. */
export const ThumbCaption = memo(function ThumbCaption({ p }: { p: Photo }) {
  const statusBadge: BadgeConfig | null = (() => {
    const problem = problemOf(p)
    if (p.status === 'READY' && problem)
      return {
        label: isBroken(p) ? t('Error') : t('Incomplete'),
        tone: 'danger',
        icon: '!',
        ariaLabel: t('Photo {problem}', { problem }),
      }
    if (isNotUploaded(p))
      return {
        label: t('Not uploaded'),
        tone: 'danger',
        icon: '!',
        ariaLabel: t('Not uploaded'),
      }
    switch (p.status) {
      case 'READY':
        return null
      case 'PROCESSING':
      case 'QUEUED':
      case 'UPLOADING':
        return {
          label: t('Processing'),
          tone: 'warning',
          icon: null,
          ariaLabel: t('Asset processing'),
        }
      case 'ERROR':
        return { label: t('Error'), tone: 'danger', icon: '!', ariaLabel: t('Processing error') }
      case 'MISSING_SOURCE':
        return { label: t('Missing'), tone: 'danger', icon: '!', ariaLabel: t('Missing source') }
      case 'DUPLICATE':
        return { label: t('Duplicate'), tone: 'muted', icon: null, ariaLabel: t('Duplicate asset') }
      default:
        return {
          label: t('Processing'),
          tone: 'warning',
          icon: null,
          ariaLabel: t('Status: {status}', { status: p.status }),
        }
    }
  })()

  return (
    // The grid relies on all captions having the same height.
    <div className="flex h-7 items-center justify-between gap-2 border-t border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-2 text-[12px]">
      <span className="min-w-0 truncate font-semibold text-[var(--text,#1F1E1B)]">{p.name}</span>
      <span className="flex flex-none items-center gap-1.5">
        {p.rating ? (
          <span
            role="img"
            aria-label={countOf(p.rating, '{n} star', '{n} stars')}
            className="inline-flex items-center gap-0.5 font-semibold text-[var(--primary,#A56A4A)]"
          >
            <StarIcon filled className="h-3.5 w-3.5" />
            {p.rating}
          </span>
        ) : null}
        <PhotoSuggestion photo={p} />
        <PhotoDiscard photo={p} />
        {p.tag !== 'None' ? (
          <span
            role="img"
            aria-label={colorName(p.tag)}
            title={colorName(p.tag)}
            className="h-3 w-3 rounded-full"
            style={{ backgroundColor: COLOR_MAP[p.tag] }}
          />
        ) : null}
        {p.picked ? (
          <CheckIcon role="img" aria-label={t('Picked')} className="h-4 w-4 text-success-text" />
        ) : null}
        {p.rejected ? (
          <span
            role="img"
            aria-label={t('Rejected')}
            className="text-base leading-none text-[var(--danger,#C73A37)]"
          >
            ×
          </span>
        ) : null}
        {statusBadge ? <Badge {...statusBadge} /> : null}
      </span>
    </div>
  )
})
