import React from 'react'
import { ExportIcon, FrameIcon, InfoIcon, LayoutListIcon } from './icons'
import { ColorSwatch, RatingStars } from './Common'
import PhotoFlags from '../../../components/PhotoFlags'
import { OverflowMenu } from '../../../components/OverflowMenu'
import { SelectedCount } from '../../../components/SelectedPhotos'
import { AiMark } from '../../ai/AiMark'
import { suggestionLabel } from '../../ai/suggestions'
import type { AiSuggestion } from '../../../shared/api/ai'
import { photoItems, type PhotoActions } from './photoActions'
import { InteractionPatch, MobileWorkspacePanel, Photo } from '../types'
import { rich, t } from '../../../shared/i18n'
import { countPhotos } from '../../../shared/countPhotos'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'

export function SlidersIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      {...props}
    >
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  )
}

/** Bottom bar in portrait, side rail when the viewport is short. */
export function MobileNav({
  activePanel,
  onSelectPanel,
  onOpenExport,
  canExport,
  hasPhoto,
  rail,
}: {
  activePanel: MobileWorkspacePanel
  onSelectPanel: (panel: MobileWorkspacePanel) => void
  onOpenExport: () => void
  canExport: boolean
  hasPhoto: boolean
  rail: boolean
}) {
  const iconClass = 'h-5 w-5'
  const items: Array<{
    key: string
    label: string
    icon: React.ReactNode
    onClick: () => void
    active?: boolean
    disabled?: boolean
  }> = [
    {
      key: 'photos',
      label: t('Photos'),
      icon: <FrameIcon className={iconClass} aria-hidden="true" />,
      onClick: () => onSelectPanel('photos'),
      active: activePanel === 'photos',
    },
    {
      key: 'details',
      label: t('Info'),
      icon: <InfoIcon className={iconClass} aria-hidden="true" />,
      onClick: () => onSelectPanel('details'),
      active: activePanel === 'details',
      disabled: !hasPhoto,
    },
    {
      key: 'edit',
      label: t('Edit'),
      icon: <SlidersIcon className={iconClass} aria-hidden="true" />,
      onClick: () => onSelectPanel('edit'),
      active: activePanel === 'edit',
      disabled: !hasPhoto,
    },
    {
      key: 'project',
      label: t('Project'),
      icon: <LayoutListIcon className={iconClass} aria-hidden="true" />,
      onClick: () => onSelectPanel('project'),
      active: activePanel === 'project',
    },
    {
      key: 'export',
      label: t('Export', undefined, 'short'),
      icon: <ExportIcon className={iconClass} aria-hidden="true" />,
      onClick: onOpenExport,
      disabled: !canExport,
    },
  ]
  return (
    <nav
      aria-label={t('Workspace')}
      className={`flex-shrink-0 border-border bg-surface ${
        rail ? 'h-full overflow-y-auto border-r' : 'safe-bottom border-t'
      }`}
    >
      <div className={rail ? 'flex w-16 flex-col gap-1 p-1' : 'mx-auto flex max-w-xl gap-1 p-1'}>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            disabled={item.disabled}
            aria-current={item.active ? 'page' : undefined}
            className={`nav-link bar-word flex-1 disabled:opacity-40 ${rail ? '' : 'px-1'}`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}

/** Why there are fewer photos than the project has, with a way to them. */
export function HiddenRejects({
  count,
  onShow,
  short = false,
}: {
  count: number
  onShow: () => void
  /** For a row that is shared with buttons. */
  short?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onShow}
      aria-label={t('{count} rejected hidden. Show', { count })}
      className="min-h-11 whitespace-nowrap lg:min-h-0"
    >
      {short ? (
        <span className="underline">{t('{count} hidden', { count })}</span>
      ) : (
        <>
          {rich(
            '{count} rejected hidden · <0>Show</0>',
            [<span className="font-semibold underline" />],
            { count }
          )}
        </>
      )}
    </button>
  )
}

/** Grid header on compact screens: photo count and select mode. */
export function MobileGridToolbar({
  count,
  missing,
  complete = true,
  soFar = complete ? '' : ` ${t('so far')}`,
  hiddenRejects = 0,
  onShowRejects,
  selecting,
  selectedCount,
  onToggleSelecting,
  onSelectAll,
  onCompare,
  filters,
  sort,
}: {
  /** Null while a search has no answer. */
  count: number | null
  /** Added to the number: photos whose file never arrived. */
  missing: string
  /** False while more photos may come. */
  complete?: boolean
  /** Follows the number if it is not that of all photos. */
  soFar?: string
  /** Shown while nothing is being selected. */
  sort?: React.ReactNode
  hiddenRejects?: number
  onShowRejects?: () => void
  selecting: boolean
  selectedCount: number
  onToggleSelecting: () => void
  onSelectAll: () => void
  /** Undefined unless the selected photos can be compared. */
  onCompare?: () => void
  filters: React.ReactNode
}) {
  const label = selecting
    ? selectedCount
      ? t('{value} selected', { value: selectedCount })
      : t('Tap photos to select')
    : count === null
      ? null
      : !count && !missing && !complete
        ? t('Loading…')
        : countPhotos(count) + soFar + missing
  return (
    // Keep the first row of photos still when the selection count and Compare change.
    <div className="flex min-h-12 flex-shrink-0 flex-wrap items-center justify-between px-3 text-[length:min(0.8125rem,5vw)]">
      <span
        className={`min-w-0 py-1.5 font-medium text-text-muted ${selecting ? 'max-sm:basis-full' : ''} ${missing ? 'leading-tight' : 'whitespace-nowrap'}`}
        aria-live="polite"
      >
        {label}
        {hiddenRejects && !selecting && onShowRejects ? (
          <>
            {' · '}
            <HiddenRejects count={hiddenRejects} onShow={onShowRejects} short />
          </>
        ) : null}
      </span>
      <div className="ml-auto flex flex-wrap items-center justify-end">
        {selecting ? (
          <button
            type="button"
            onClick={onCompare}
            disabled={!onCompare}
            title={t('Compare two to four selected photos')}
            className="btn btn--plain btn--compact min-h-control px-2"
          >
            {t('Compare')}
          </button>
        ) : null}
        {selecting ? (
          <button
            type="button"
            onClick={onSelectAll}
            disabled={complete && selectedCount >= (count ?? 0)}
            className="btn btn--plain btn--compact min-h-control px-2"
          >
            {t('Select all')}
          </button>
        ) : (
          sort
        )}
        {filters}
        <button
          type="button"
          onClick={onToggleSelecting}
          aria-pressed={selecting}
          disabled={!count}
          className="btn btn--plain btn--compact min-h-control px-2"
        >
          {selecting ? t('Done') : t('Select')}
        </button>
      </div>
    </div>
  )
}

export type Culling = Pick<Photo, 'rating' | 'picked' | 'rejected' | 'tag'>

/** What the photos have in common. */
export function commonCulling(photos: Photo[]): Culling {
  const [first] = photos
  const same = (key: keyof Culling) => photos.every((photo) => photo[key] === first[key])
  return {
    rating: first && same('rating') ? first.rating : 0,
    tag: first && same('tag') ? first.tag : 'None',
    picked: photos.length > 0 && photos.every((photo) => photo.picked),
    rejected: photos.length > 0 && photos.every((photo) => photo.rejected),
  }
}

/** Rating, pick, reject and color label for the open or the selected photos, sized for thumbs. */
export function CullingBar({
  value: photo,
  disabled,
  suggestion,
  suggested = 0,
  suggestsDelete = false,
  onUseSuggestion,
  position,
  showSelection,
  photoSteps,
  photoActions,
  onChange,
}: {
  value: Culling
  disabled?: boolean
  /** What the AI suggests for the open photo. */
  suggestion?: AiSuggestion | null
  /** How many of the photos have a suggestion the user has not decided about. */
  suggested?: number
  /** The AI suggests to delete the open photo. Its info says why. */
  suggestsDelete?: boolean
  onUseSuggestion?: () => void
  /** Where the user is. Phones say it in the header. */
  position?: string
  /** In the desktop grid the selection is distinct from the current position. */
  showSelection?: boolean
  photoSteps?: React.ReactNode
  /** The menu for these photos. Phones have it elsewhere. */
  photoActions?: PhotoActions
  onChange: (patch: InteractionPatch) => void
}) {
  const { compact } = useCompactLayout()
  const actions = photoActions ? photoItems(photoActions) : []
  const photos = countPhotos(suggested)
  return (
    <fieldset
      data-keep-clear
      disabled={disabled}
      aria-label={t('Cull')}
      className="@container flex min-w-0 flex-shrink-0 flex-wrap items-center justify-between gap-y-1 border-0 border-t border-border bg-surface px-[4px] py-1 disabled:opacity-40 @[40rem]:gap-x-1 @[40rem]:px-2"
    >
      {/* On a phone the eight controls fit across 360 px and stay put when the suggestion goes. */}
      <div className="contents min-w-0 flex-wrap items-center @[40rem]:flex">
        {suggestion || suggested ? (
          <button
            type="button"
            onClick={onUseSuggestion}
            aria-label={
              suggestion
                ? t('{suggestion}. Use it', { suggestion: suggestionLabel(suggestion) })
                : t('Use AI ratings for {photos}', { photos })
            }
            title={suggestion ? suggestionLabel(suggestion) : t('Your own ratings stay')}
            className="btn btn--ai btn--compact w-full px-2.5 pointer-coarse:min-h-control @[40rem]:order-last @[40rem]:ml-1 @[40rem]:w-auto"
          >
            <AiMark className="h-3.5 w-3.5" />
            {suggestion ? (
              <>
                {t('Use')}
                {suggestion.pick ? <span className="@max-[40rem]:hidden">{t(', with pick')}</span> : null}
              </>
            ) : (
              t('Use AI ratings for {photos}', { photos })
            )}
          </button>
        ) : null}
        <RatingStars
          rating={photo.rating}
          suggested={suggestion?.rating}
          onRate={(rating) => onChange({ rating })}
        />
      </div>
      {!compact && position ? (
        <div className="flex min-w-0 items-center gap-2">
          <p
            aria-live={photoActions && !showSelection ? 'polite' : undefined}
            className="truncate text-footnote tabular-nums text-text-muted"
          >
            {position}
          </p>
          {showSelection && photoActions ? (
            <SelectedCount count={photoActions.selectedCount} className="tabular-nums" />
          ) : null}
          {photoSteps}
          {actions.length ? (
            <OverflowMenu
              label={t('Actions for these photos')}
              items={actions}
              disabled={disabled}
              trigger={{
                content: t('Actions'),
                className: 'btn btn--secondary btn--compact',
              }}
            />
          ) : null}
        </div>
      ) : null}
      <div className="flex min-w-[132px] max-w-[19.5rem] flex-1 items-center @[40rem]:min-w-[calc(132px+0.75rem)] @[40rem]:gap-1.5">
        <PhotoFlags
          place="bar"
          value={photo}
          onChange={onChange}
          suggestsDelete={suggestsDelete}
        />
        <ColorSwatch large value={photo.tag} onPick={(tag) => onChange({ tag })} />
      </div>
    </fieldset>
  )
}
