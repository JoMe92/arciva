import React from 'react'
import { gridSrcSet } from '../../../shared/api/gridImages'
import { withBase } from '../../../shared/api/base'
import type { ImageHubAsset } from '../../../shared/api/hub'
import { openSuggestion, SuggestionBadge } from '../../ai/suggestions'
import BlurredPhoto from '../../../components/BlurredPhoto'
import BrokenPhoto from '../../../components/BrokenPhoto'
import PlaceSign, { placeText } from '../../../components/PlaceSign'
import { SelectButton, SelectMark } from '../../../components/SelectMark'
import type { HubTile, HubViewMode } from '../types'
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
  /** Shows a placeholder instead of loading the photo. */
  passing?: boolean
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
  passing?: boolean
  className: string
}> = ({ tile, width, passing, className }) => {
  const thumb = withBase(tile.primary.thumb_url)
  const picture = usePicture(thumb)
  const holdsBack = useHoldsBack()
  if (tile.primary.broken)
    return (
      <div className={className}>
        <BrokenPhoto />
      </div>
    )
  // New photos have no thumbnail until the server has processed them.
  if (!thumb || passing) return <div className={`bg-[var(--sand-100,#F3EBDD)] ${className}`} />
  if (picture !== 'load')
    return (
      <BlurredPhoto
        placeholder={tile.primary.placeholder}
        signed={picture === 'missing'}
        className={className}
      />
    )
  return (
    <img
      src={thumb}
      // The browser picks the smallest size that looks sharp on this screen.
      srcSet={holdsBack ? undefined : gridSrcSet(tile.primary)}
      sizes={`${width}px`}
      alt=""
      loading="lazy"
      decoding="async"
      className={`bg-[var(--sand-100,#F3EBDD)] object-cover ${className}`}
    />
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
  if (!asset.rating && !suggestion) return null
  return (
    <span
      title={
        asset.rating && asset.projects?.length
          ? t('Rated in {value}', { value: asset.projects.map(({ title }) => title).join(', ') })
          : undefined
      }
      className={`absolute left-1.5 inline-flex rounded-full bg-black/60 px-1 py-0.5 text-[11px] font-semibold text-white ${className}`}
    >
      {asset.rating ? (
        <span
          role="img"
          aria-label={count(asset.rating, '{n} star', '{n} stars')}
          className="px-0.5"
        >
          ★ {asset.rating}
        </span>
      ) : (
        <SuggestionBadge suggestion={suggestion} onPhoto />
      )}
    </span>
  )
}

export default function AssetTile({
  tile,
  viewMode,
  compact,
  selected,
  disabled,
  passing,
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
  // It says more than "From the phone".
  const onlyHere = Boolean(tile.phone ?? primary.on_phone)
  const fromPhone = primary.source === 'phone' && !onlyHere

  const badge = 'rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white'
  const typeBadge =
    type === 'JPEG' && !goesHome && !fromPhone && !place ? null : (
      <span className="absolute left-1.5 top-1.5 flex gap-1">
        {type === 'JPEG' ? null : <span className={badge}>{type}</span>}
        {place ? (
          <span className={`${badge} flex items-center`}>
            <PlaceSign place={place} />
          </span>
        ) : null}
        {/* Two phones on one photo would only confuse. */}
        {fromPhone && !place ? (
          <span className={`${badge} flex items-center`} title={t('From the phone')}>
            <PhoneIcon className="h-3.5 w-3.5" />
          </span>
        ) : null}
        {goesHome ? (
          <span className={`${badge} flex items-center`} title={t('On its way home')}>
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

  const addedBadge = (
    <span className="rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">
      {t('In project')}
    </span>
  )

  const button = (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`${name}, ${date}${primary.type === 'VIDEO' ? t(', video') : ''}${primary.exported ? t(', export') : ''}${primary.broken ? t(', could not be read') : ''}${onlyHere ? t(', only on this phone') : ''}${fromPhone ? t(', from the phone') : ''}${goesHome ? t(', not at home yet') : ''}${place ? `, ${placeText(place)}` : ''}${disabled ? t(', already in this project') : ''}`}
      className={`relative flex h-full w-full min-w-0 overflow-hidden text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed ${
        list
          ? 'items-center gap-3 rounded-lg border bg-[var(--surface,#FFFFFF)] px-3'
          : `flex-col ${compact ? 'rounded' : 'rounded-lg border bg-[var(--surface,#FFFFFF)]'}`
      } ${
        selected
          ? 'border-[var(--primary,#A56A4A)] ring-2 ring-inset ring-[var(--primary,#A56A4A)]'
          : 'border-[var(--border,#E1D3B9)] hover:border-[var(--text-muted,#6B645B)]'
      }`}
    >
      {list ? (
        <>
          <Photo
            tile={tile}
            passing={passing}
            width={64}
            className={`h-12 w-16 flex-shrink-0 rounded ${disabled ? 'opacity-40' : ''}`}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">
              {primary.original_filename}
            </span>
            <span className="block truncate text-xs text-[var(--text-muted,#6B645B)]">
              {date} ·{' '}
              {onlyHere
                ? tile.phone?.waitsFor === 'wifi'
                  ? t('Waits for Wi-Fi')
                  : t('Only on this phone')
                : type}
              {fromPhone ? ` · ${t('From the phone')}` : null}
            </span>
          </span>
          {place ? <PlaceSign place={place} className="h-5 w-5 text-text-muted" /> : null}
          <span className="hidden w-28 text-xs text-[var(--text-muted,#6B645B)] md:block">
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
            passing={passing}
            width={width}
            className={`min-h-0 w-full flex-1 ${disabled ? 'opacity-40' : ''}`}
          />
          {typeBadge}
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
              <span className="block text-xs text-[var(--text-muted,#6B645B)]">{date}</span>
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
    <div className="group relative h-full w-full min-w-0">
      {button}
      {onSelect && !disabled ? (
        <SelectButton name={name} selected={false} row={list} onClick={onSelect} />
      ) : null}
    </div>
  )
}
