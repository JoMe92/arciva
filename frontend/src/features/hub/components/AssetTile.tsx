import React from 'react'
import { gridSizes, gridSrcSet } from '../../../shared/api/gridImages'
import { withBase } from '../../../shared/api/base'
import type { ImageHubAsset } from '../../../shared/api/hub'
import { openSuggestion, SuggestionBadge } from '../../ai/suggestions'
import BlurredPhoto from '../../../components/BlurredPhoto'
import { DiscardBadge } from '../../ai/discard'
import { suggestsDiscard } from '../discardPhotos'
import { GridPicture } from '../../../shared/components/GridPicture'
import BrokenPhoto from '../../../components/BrokenPhoto'
import { pictureFailed, useUnreadable } from '../../../shared/phonePictures'
import PlaceSign, { placeText } from '../../../components/PlaceSign'
import { SelectButton, SelectMark } from '../../../components/SelectMark'
import type { HubTile, HubViewMode } from '../types'
import { StarIcon } from '../../../shared/icons/FeedbackIcons'
import { GoesHomeIcon } from '../../../shared/icons/GoesHomeIcon'
import { PhoneIcon } from '../../../shared/icons/PhoneIcon'
import { useHoldsBack, usePicture } from '../../../shared/mobileData'
import { photoDateLabel } from '../utils'
import type { PhotoPlace } from '../../../shared/photoPlaces'
import { pictureFormat } from '../../../shared/photoFiles'
import { t, count } from '../../../shared/i18n'

type AssetTileProps = {
  tile: HubTile
  viewMode: HubViewMode
  /** Shows only the photo, for small screens. */
  compact?: boolean
  /** Undefined if tiles open a photo instead of selecting it. */
  selected?: boolean
  disabled?: boolean
  /** Not yet on the storage at home, so only this server has it. */
  goesHome?: boolean
  /** Without a connection: whether it opens from this phone. */
  place?: PhotoPlace
  /** Width in the grid, to load a photo that is sharp enough. */
  width?: number
  onClick: (event: React.MouseEvent) => void
  /** Selects the photo while a click still opens it. */
  onSelect?: (event: React.MouseEvent) => void
  onContextMenu?: (event: React.MouseEvent) => void
}

const Photo: React.FC<{
  tile: HubTile
  width: number
  height: number
  className: string
}> = ({ tile, width, height, className }) => {
  const photo = tile.primary
  const ratio = photo.width && photo.height ? photo.width / photo.height : null
  const thumb = withBase(tile.primary.thumb_url)
  const picture = usePicture(thumb)
  const holdsBack = useHoldsBack()
  const unreadable = useUnreadable(thumb)
  if (tile.primary.broken || tile.primary.not_uploaded || unreadable)
    return (
      <div className={className}>
        <BrokenPhoto codes={tile.primary.not_uploaded ? ['NOT_UPLOADED'] : []} />
      </div>
    )
  if (thumb && picture !== 'load')
    return (
      <BlurredPhoto
        placeholder={tile.primary.placeholder}
        signed={picture === 'missing'}
        className={className}
      />
    )
  return (
    <span className={`relative block overflow-hidden bg-surface-muted ${className}`}>
      {/* New photos have no thumbnail until the server has processed them. */}
      {thumb ? (
        <GridPicture
          src={thumb}
          // The browser picks the smallest size that looks sharp on this screen.
          srcSet={holdsBack ? undefined : gridSrcSet(tile.primary)}
          sizes={gridSizes(width, height, ratio, 'cover')}
          className="h-full w-full object-cover"
          onError={() => void pictureFailed(thumb)}
        />
      ) : null}
    </span>
  )
}

function TileRating({ asset, className }: { asset: ImageHubAsset; className: string }) {
  const state = asset.projects?.[0]?.metadata_state
  const suggestion = asset.ai_rating
    ? openSuggestion(
        {
          id: asset.asset_id,
          rating: asset.rating ?? 0,
          picked: Boolean(state?.picked),
          rejected: Boolean(state?.rejected),
        },
        { [asset.asset_id]: { rating: asset.ai_rating, pick: Boolean(asset.ai_pick) } }
      )
    : null
  const discard = suggestsDiscard(asset)
  if (!asset.rating && !suggestion && !discard) return null
  return (
    <span
      title={
        asset.rating && asset.projects?.length
          ? t('Rated in {value}', { value: asset.projects.map(({ title }) => title).join(', ') })
          : undefined
      }
      className={`badge badge--photo absolute left-1.5 px-1 ${className}`}
    >
      {asset.rating ? (
        <span aria-hidden="true" className="inline-flex items-center gap-0.5">
          <StarIcon filled className="h-4 w-4" />
          {asset.rating}
        </span>
      ) : (
        <SuggestionBadge suggestion={suggestion} onPhoto wordClass="hidden @min-[7.5rem]:inline" />
      )}
      {discard ? <DiscardBadge onPhoto /> : null}
    </span>
  )
}

export default function AssetTile({
  tile,
  viewMode,
  compact,
  selected,
  disabled,
  goesHome,
  place,
  width = compact ? 128 : 256,
  onClick,
  onSelect,
  onContextMenu,
}: AssetTileProps) {
  const { primary } = tile
  const date = photoDateLabel(primary)
  // In long lists, the name follows once the tile is on the screen.
  const name = primary.original_filename || t('Photo')
  const type =
    tile.isPaired && tile.secondary
      ? t('JPEG + RAW')
      : primary.type === 'VIDEO'
        ? primary.exported
          ? t('Exported video')
          : t('Video')
        : primary.exported
          ? t('Export', undefined, 'a file')
          : primary.type === 'JPEG'
            ? pictureFormat(name)
            : primary.type
  const selectable = selected !== undefined && !disabled
  const list = viewMode === 'list'
  const rating =
    !list && primary.rating ? `, ${count(primary.rating, '{n} star', '{n} stars')}` : ''
  // It says more than "From the phone".
  const onlyHere = Boolean(tile.phone ?? primary.on_phone)
  const fromPhone = primary.source === 'phone' && !onlyHere

  const badge = 'badge badge--photo'
  const typeBadge =
    type === 'JPEG' && !goesHome && !fromPhone && !place ? null : (
      <span className="absolute left-1.5 top-1.5 flex gap-1">
        {type === 'JPEG' ? null : <span className={badge}>{type}</span>}
        {place ? (
          <span className={badge}>
            <PlaceSign place={place} />
          </span>
        ) : null}
        {/* Two phones on one photo would only confuse. */}
        {fromPhone && !place ? (
          <span className={badge} title={t('From the phone')}>
            <PhoneIcon className="h-3.5 w-3.5" />
          </span>
        ) : null}
        {goesHome ? (
          <span className={badge} title={t('On its way home')}>
            <GoesHomeIcon className="h-3.5 w-3.5" />
          </span>
        ) : null}
      </span>
    )

  const phoneBadge = onlyHere ? (
    <span className={`${badge} absolute left-1.5 ${compact ? 'bottom-1' : 'bottom-[3.75rem]'}`}>
      {tile.phone?.problem
        ? t('Not backed up')
        : tile.phone?.waitsFor === 'wifi'
          ? t('Waits for Wi-Fi')
          : t('On phone')}
    </span>
  ) : null

  const addedBadge = <span className="badge badge--photo">{t('In project')}</span>

  const button = (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`${name}, ${date}${rating}${primary.type === 'VIDEO' ? t(', video') : ''}${primary.exported ? t(', export') : ''}${primary.broken ? t(', could not be read') : ''}${primary.not_uploaded ? t(', not uploaded') : ''}${onlyHere ? t(', only on this phone') : ''}${fromPhone ? t(', from the phone') : ''}${goesHome ? t(', not at home yet') : ''}${suggestsDiscard(primary) ? t(', suggested to delete') : ''}${place ? `, ${placeText(place)}` : ''}${disabled ? t(', already in this project') : ''}`}
      className={`relative flex h-full w-full min-w-0 overflow-hidden text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed ${
        list
          ? 'items-center gap-3 rounded-lg border bg-surface px-3'
          : `flex-col ${compact ? 'rounded' : 'rounded-lg border bg-surface'}`
      } ${
        selected
          ? // Above the photo, which would hide a ring of the button itself.
            'border-primary after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-[3px] after:ring-inset after:ring-primary'
          : 'border-border hover:border-text-muted'
      }`}
    >
      {list ? (
        <>
          <Photo
            tile={tile}
            width={64}
            height={48}
            className={`h-12 w-16 flex-shrink-0 rounded ${disabled ? 'opacity-40' : ''}`}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">
              {primary.original_filename}
            </span>
            <span className="block truncate text-xs text-text-muted">
              {date} ·{' '}
              {onlyHere
                ? tile.phone?.waitsFor === 'wifi'
                  ? t('Waits for Wi-Fi')
                  : t('Only on this phone')
                : type}
              {fromPhone ? ` · ${t('From the phone')}` : null}
              {suggestsDiscard(primary) ? ` · ${t('Suggested to delete')}` : null}
            </span>
          </span>
          {place ? <PlaceSign place={place} className="h-5 w-5 text-text-muted" /> : null}
          <span className="hidden w-28 text-xs text-text-muted md:block">
            {primary.width && primary.height ? `${primary.width} × ${primary.height}` : ''}
          </span>
          {selectable ? <SelectMark selected={selected} /> : null}
          {/* The room for the circle that appears below the mouse. */}
          {onSelect && !disabled ? <span className="w-6 flex-shrink-0" /> : null}
          {disabled ? addedBadge : null}
        </>
      ) : (
        <>
          <Photo
            tile={tile}
            width={width}
            height={compact ? width : (width * 2) / 3}
            className={`min-h-0 w-full flex-1 ${disabled ? 'opacity-40' : ''}`}
          />
          {/* A small tile has room for one of them, and only this one says why it is grey. */}
          {disabled && compact ? null : typeBadge}
          {phoneBadge}
          <TileRating
            asset={primary}
            className={
              // Above the sign, which can be as wide as a small tile.
              onlyHere
                ? compact
                  ? 'bottom-7'
                  : 'bottom-[5.25rem]'
                : compact
                  ? 'bottom-1'
                  : 'bottom-[3.75rem]'
            }
          />
          {disabled ? <span className="absolute right-1.5 top-1.5">{addedBadge}</span> : null}
          {compact ? null : (
            <span className="block w-full flex-shrink-0 px-3 py-2">
              <span className="block truncate text-sm font-semibold">
                {primary.original_filename}
              </span>
              <span className="block text-xs text-text-muted">{date}</span>
            </span>
          )}
          {selectable ? (
            <span className="absolute right-1.5 top-1.5">
              <SelectMark selected={selected} />
            </span>
          ) : null}
        </>
      )}
    </button>
  )
  // The same elements with and without the circle, or the photo would lose the focus.
  return (
    <div className="group @container relative h-full w-full min-w-0">
      {button}
      {onSelect && !disabled ? (
        <SelectButton name={name} selected={false} row={list} onClick={onSelect} />
      ) : null}
    </div>
  )
}
