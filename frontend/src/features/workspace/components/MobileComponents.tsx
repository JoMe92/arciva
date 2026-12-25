import React from 'react'
import { ExportIcon, FrameIcon, ImportIcon, InfoIcon, LayoutListIcon } from './icons'
import { ColorSwatch, StarIcon } from './Common'
import { OverflowMenu } from '../../../components/OverflowMenu'
import { SparkIcon } from '../../ai/SparkIcon'
import { suggestionLabel } from '../../ai/suggestions'
import type { AiSuggestion } from '../../../shared/api/ai'
import { photoItems, type PhotoActions } from './photoActions'
import { InteractionPatch, MobileWorkspacePanel, Photo } from '../types'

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
      label: 'Photos',
      icon: <FrameIcon className={iconClass} aria-hidden="true" />,
      onClick: () => onSelectPanel('photos'),
      active: activePanel === 'photos',
    },
    {
      key: 'edit',
      label: 'Edit',
      icon: <SlidersIcon className={iconClass} aria-hidden="true" />,
      onClick: () => onSelectPanel('edit'),
      active: activePanel === 'edit',
      disabled: !hasPhoto,
    },
    {
      key: 'details',
      label: 'Info',
      icon: <InfoIcon className={iconClass} aria-hidden="true" />,
      onClick: () => onSelectPanel('details'),
      active: activePanel === 'details',
      disabled: !hasPhoto,
    },
    {
      key: 'project',
      label: 'Project',
      icon: <LayoutListIcon className={iconClass} aria-hidden="true" />,
      onClick: () => onSelectPanel('project'),
      active: activePanel === 'project',
    },
    {
      key: 'export',
      label: 'Export',
      icon: <ExportIcon className={iconClass} aria-hidden="true" />,
      onClick: onOpenExport,
      disabled: !canExport,
    },
  ]
  return (
    <nav
      aria-label="Workspace"
      className={`flex-shrink-0 border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] ${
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
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors disabled:opacity-40 ${
              rail ? 'min-h-[52px]' : 'min-h-[52px] px-1'
            } ${
              item.active
                ? 'bg-[var(--sand-100,#F3EBDD)] text-[var(--text,#1F1E1B)]'
                : 'text-[var(--text-muted,#6B645B)]'
            }`}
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
      aria-label={`${count} rejected hidden. Show`}
      className="min-h-11 whitespace-nowrap lg:min-h-0"
    >
      {short ? (
        <span className="underline">{count} hidden</span>
      ) : (
        <>
          {count} rejected hidden · <span className="font-semibold underline">Show</span>
        </>
      )}
    </button>
  )
}

/** Grid header on compact screens: photo count and select mode. */
export function MobileGridToolbar({
  count,
  complete = true,
  hiddenRejects = 0,
  onShowRejects,
  selecting,
  selectedCount,
  onToggleSelecting,
  onSelectAll,
  onCompare,
  onImport,
  sort,
}: {
  count: number
  /** False while more photos may come. */
  complete?: boolean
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
  onImport: () => void
}) {
  const label = selecting
    ? selectedCount
      ? `${selectedCount} selected`
      : 'Tap photos to select'
    : !count && !complete
      ? 'Loading…'
      : `${count} photo${count === 1 ? '' : 's'}${complete ? '' : ' so far'}`
  return (
    <div className="flex h-12 flex-shrink-0 items-center justify-between px-3 text-[13px]">
      <span
        className="whitespace-nowrap font-medium text-[var(--text-muted,#6B645B)]"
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
      <div className="flex items-center">
        {onCompare ? (
          <button
            type="button"
            onClick={onCompare}
            className="h-11 rounded-full px-3 font-semibold text-[var(--primary-strong,#8A5237)] max-[380px]:px-2"
          >
            Compare
          </button>
        ) : null}
        {selecting ? (
          <button
            type="button"
            onClick={onSelectAll}
            disabled={complete && selectedCount >= count}
            className="h-11 rounded-full px-3 font-semibold text-[var(--text,#1F1E1B)] disabled:opacity-40"
          >
            Select all
          </button>
        ) : (
          <>
            {sort}
            <button
              type="button"
              onClick={onImport}
              aria-label="Import"
              className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 font-semibold text-[var(--text,#1F1E1B)] max-[400px]:px-0"
            >
              <ImportIcon className="h-4 w-4" aria-hidden="true" />
              <span className="max-[400px]:hidden">Import</span>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onToggleSelecting}
          aria-pressed={selecting}
          disabled={!count}
          className="inline-flex h-11 min-w-[72px] items-center justify-center rounded-full px-3 font-semibold text-[var(--text,#1F1E1B)] disabled:opacity-40"
        >
          {selecting ? 'Done' : 'Select'}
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
  onUseSuggestion,
  position,
  photoActions,
  onChange,
}: {
  value: Culling
  disabled?: boolean
  /** What the AI suggests for the open photo. */
  suggestion?: AiSuggestion | null
  /** How many of the photos have a suggestion the user has not decided about. */
  suggested?: number
  onUseSuggestion?: () => void
  /** Where the user is. Phones say it in the header. */
  position?: string
  /** The menu for these photos. Phones have it elsewhere. */
  photoActions?: PhotoActions
  onChange: (patch: InteractionPatch) => void
}) {
  const actions = photoActions ? photoItems(photoActions) : []
  const flagClass = (active: boolean, tone: string) =>
    `inline-flex h-11 w-11 items-center justify-center rounded-full border transition-colors ${
      active
        ? `${tone} border-transparent`
        : 'border-[var(--border,#E1D3B9)] text-[var(--text,#1F1E1B)]'
    }`
  const photos = `${suggested} photo${suggested === 1 ? '' : 's'}`
  const useButton = (className: string) => (
    <button
      type="button"
      onClick={onUseSuggestion}
      aria-label={
        suggestion ? `${suggestionLabel(suggestion)}. Use it` : `Use AI ratings for ${photos}`
      }
      title={suggestion ? suggestionLabel(suggestion) : 'Your own ratings stay'}
      className={`inline-flex h-9 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-dashed border-[var(--ai,#2C5B58)] px-2.5 text-[13px] font-semibold text-[var(--ai,#2C5B58)] hover:bg-[var(--surface-hover,#F4EBDD)] pointer-coarse:h-11 ${className}`}
    >
      <SparkIcon className="h-3.5 w-3.5" />
      {suggestion ? (
        <>Use{suggestion.pick ? <span className="max-sm:hidden">, with pick</span> : null}</>
      ) : (
        `Use AI ratings for ${photos}`
      )}
    </button>
  )
  return (
    <fieldset
      disabled={disabled}
      aria-label="Cull"
      className="flex min-w-0 flex-shrink-0 flex-wrap items-center justify-between gap-1 border-0 border-t border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-2 py-1 disabled:[&>*]:opacity-40"
    >
      {/* Beside the stars, a phone only has room for one word. */}
      {suggested && !suggestion ? useButton('w-full sm:hidden') : null}
      <div className="flex min-w-0 items-center" role="group" aria-label="Rating">
        {([1, 2, 3, 4, 5] as const).map((value) => (
          <button
            key={value}
            type="button"
            // The current rating again removes it.
            onClick={() => onChange({ rating: photo.rating === value ? 0 : value })}
            aria-label={`Rate ${value} star${value === 1 ? '' : 's'}`}
            aria-pressed={photo.rating >= value}
            className={`inline-flex h-11 min-w-0 items-center justify-center ${suggestion ? 'w-8 sm:w-11' : 'w-11'} ${
              photo.rating >= value
                ? 'text-[var(--primary,#A56A4A)]'
                : suggestion && suggestion.rating >= value
                  ? 'text-[var(--ai,#2C5B58)]'
                  : 'text-[var(--border-strong,#C8BFAF)]'
            }`}
          >
            <StarIcon filled={photo.rating >= value} className="h-6 w-6" />
          </button>
        ))}
        {suggestion ? useButton('ml-1') : suggested ? useButton('ml-1 max-sm:hidden') : null}
      </div>
      {position ? (
        <div className="flex min-w-0 items-center gap-2 max-lg:hidden">
          <p className="truncate text-footnote tabular-nums text-text-muted">{position}</p>
          {actions.length ? (
            <OverflowMenu
              label="Actions for these photos"
              items={actions}
              disabled={disabled}
              trigger={{
                content: 'Actions',
                className:
                  'inline-flex h-9 flex-shrink-0 items-center rounded-full border border-border bg-surface px-3 text-[13px] font-semibold hover:border-text-muted pointer-coarse:h-11',
              }}
            />
          ) : null}
        </div>
      ) : null}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label="Pick"
          aria-pressed={photo.picked}
          onClick={() => onChange({ picked: !photo.picked })}
          className={flagClass(photo.picked, 'bg-success text-on-state')}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m5 12.500 4.500 4.500L19 7.500" />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Reject"
          aria-pressed={photo.rejected}
          onClick={() => onChange({ rejected: !photo.rejected })}
          className={flagClass(photo.rejected, 'bg-danger-fill text-white')}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <ColorSwatch large value={photo.tag} onPick={(tag) => onChange({ tag })} />
      </div>
    </fieldset>
  )
}
