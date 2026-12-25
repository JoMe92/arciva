import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react'
import { ProgressSlot } from '../../hub/progressSlot'
import TurnIcon from '../../../components/TurnIcon'
import UprightIcon from '../../../components/UprightIcon'
import {
  CalendarIcon,
  LabelIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExportIcon,
  FilterIcon,
  FrameIcon,
  PlayIcon,
  PrintIcon,
  SettingsIcon,
  CopyIcon,
  FolderMinusIcon,
  PasteIcon,
  ShortcutIcon,
  MergeIcon,
  PanoramaIcon,
  StackIcon,
  ImportIcon,
} from './icons'
import FilmIcon from '../../../shared/icons/FilmIcon'
import { AgentButton } from '../../agent/Agent'
import { useNarrowPage, useRoomBesideAgent } from '../../agent/agentSize'
import CollageIcon from '../../../shared/icons/CollageIcon'
import LinkIcon from '../../../shared/icons/LinkIcon'
import MapIcon from '../../../shared/icons/MapIcon'
import TrashIcon from '../../../shared/icons/TrashIcon'
import { openHelp } from '../../../shared/help'
import { usePageTitle } from '../../../shared/hooks/usePageTitle'
import HelpIcon from '../../../shared/icons/HelpIcon'
import LogoutIcon from '../../../shared/icons/LogoutIcon'
import ShortcutsDialog from '../../../components/ShortcutsDialog'
import { OverflowMenu, type OverflowMenuItem } from '../../../components/OverflowMenu'
import StoneTrailLogo from '../../../components/StoneTrailLogo'
import { useTheme } from '../../../shared/theme'
import { countLabel } from '../../hub/utils'
import { ClearFiltersButton } from '../../../components/ActiveFilters'
import SaveStatus from '../../../components/SaveStatus'
import { WorkspaceFilterControls, ColorTag } from '../types'
import { apart, photoItems, shareItems, usable, type PhotoActions } from './photoActions'
import PhotoFinderFields from './PhotoFinderFields'
import { OverlayDialog, CountBadge, StarIcon } from './Common'
import { COLOR_MAP } from '../utils'
import { AUTO_ACTIONS, type QuickFixAction } from '../autoActions'

const FILTERS_DIALOG_ID = 'workspace-filters-dialog'

export function TopBar({
  projectName,
  onBack,
  onRename,
  renamePending,
  renameError,
  view,
  onChangeView,
  gridSize,
  minGridSize,
  onGridSizeChange,
  filters,
  filterCount,
  onResetFilters,
  resetInHeader = false,
  stackPairsEnabled,
  onToggleStackPairs,
  stackTogglePending,
  nextAfterRating = false,
  onNextAfterRatingChange,
  onOpenExport,
  onOpenSettings,
  layout = 'desktop',
  onLogout,
  backLabel = 'Back to projects',
  onQuickFix,
  keepOnPhone,
  onUndo,
  filmStudio = false,
  onToggleFilmStudio,
  onCompare,
  onSlideshow,
  photoPosition,
  actionsInBar = false,
  ...actions
}: PhotoActions & {
  projectName: string
  onBack: () => void
  onRename: (next: string) => Promise<void> | void
  renamePending?: boolean
  renameError?: string | null
  view: 'grid' | 'detail'
  onChangeView: (next: 'grid' | 'detail') => void
  gridSize: number
  minGridSize: number
  onGridSizeChange: (value: number) => void
  filters: WorkspaceFilterControls
  filterCount: number
  onResetFilters: () => void
  /** Phones on their side have no room to list the filters below the header. */
  resetInHeader?: boolean
  stackPairsEnabled: boolean
  onToggleStackPairs: (next: boolean) => void
  stackTogglePending?: boolean
  nextAfterRating?: boolean
  onNextAfterRatingChange?: (next: boolean) => void
  onOpenExport: () => void
  onOpenSettings: () => void
  layout?: 'desktop' | 'mobile'
  onLogout?: () => void
  backLabel?: string
  onQuickFix?: (action: QuickFixAction) => void
  /** Only in the app for phones. */
  keepOnPhone?: { label: string; disabled: boolean; onSelect: () => void }
  /** Phones have no undo key; the Edit panel has its own buttons. */
  onUndo?: () => void
  /** Whether the tools for scans of film are open. */
  filmStudio?: boolean
  onToggleFilmStudio?: () => void
  /** Undefined unless the selected photos can be compared. */
  onCompare?: () => void
  /** Undefined while there are no photos to show. */
  onSlideshow?: () => void
  /** Which photo is open, on compact screens. */
  photoPosition?: string
  /** The bar at the bottom has the actions on photos. */
  actionsInBar?: boolean
}) {
  const { selectedCount } = actions

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(projectName)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const filtersButtonRef = useRef<HTMLButtonElement | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [filtersAnchorRect, setFiltersAnchorRect] = useState<DOMRect | null>(null)
  const { mode, setPreference } = useTheme()

  const syncFiltersAnchor = useCallback(() => {
    if (!filtersButtonRef.current) return
    setFiltersAnchorRect(filtersButtonRef.current.getBoundingClientRect())
  }, [])

  const closeFilters = useCallback(() => {
    setFiltersOpen(false)
    setFiltersAnchorRect(null)
    filtersButtonRef.current?.focus()
  }, [])

  useLayoutEffect(() => {
    if (!filtersOpen) return
    const handle = () => syncFiltersAnchor()
    handle()
    window.addEventListener('resize', handle)
    window.addEventListener('scroll', handle, true)
    return () => {
      window.removeEventListener('resize', handle)
      window.removeEventListener('scroll', handle, true)
    }
  }, [filtersOpen, syncFiltersAnchor])

  useEffect(() => {
    if (!editing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraft(projectName)
    }
  }, [projectName, editing])

  useEffect(() => {
    if (!editing) return
    if (inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [editing])

  const startEditing = useCallback(() => {
    setDraft(projectName)
    setEditing(true)
  }, [projectName])

  const cancelEditing = useCallback(() => {
    setDraft(projectName)
    setEditing(false)
  }, [projectName])

  const commitRename = useCallback(async () => {
    const trimmed = draft.trim()
    if (!trimmed) {
      setDraft(projectName)
      setEditing(false)
      return
    }
    if (trimmed === projectName.trim()) {
      setEditing(false)
      return
    }
    try {
      await onRename(trimmed)
      setEditing(false)
    } catch {
      // keep editing so the user can resolve the error surfaced below
    }
  }, [draft, onRename, projectName])

  const handleTitleKey = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault()
        commitRename()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        cancelEditing()
      }
    },
    [cancelEditing, commitRename]
  )

  const handleBlur = useCallback(() => {
    if (renamePending) return
    void commitRename()
  }, [commitRename, renamePending])

  const filterLabel = filterCount ? `Filters, ${filterCount} active` : 'Filters'
  const compact = layout === 'mobile'
  const narrow = useNarrowPage() && !compact
  const room = useRoomBesideAgent()
  const canExport = selectedCount > 0

  const shares = shareItems(actions)
  /** A phone shows what belongs to the open photo, and the rest over all photos. */
  const photoOpen = compact && photoPosition !== undefined

  const allItems: OverflowMenuItem[] = [
    ...(compact && onToggleFilmStudio
      ? [
          {
            key: 'film-studio',
            label: 'Film studio',
            icon: <FilmIcon className="h-5 w-5" />,
            onSelect: onToggleFilmStudio,
            checked: filmStudio,
          },
        ]
      : []),
    ...(compact && onUndo
      ? [
          {
            key: 'undo',
            label: 'Undo last edit',
            icon: <UndoIcon className="h-5 w-5" aria-hidden="true" />,
            onSelect: onUndo,
          },
        ]
      : []),
    ...(compact && onQuickFix
      ? [
          {
            key: 'quick-fix',
            label: 'Auto',
            icon: <WandIcon className="h-5 w-5" />,
            onSelect: () => onQuickFix('all'),
            disabled: !canExport,
          },
        ]
      : []),
    ...(narrow && onCompare
      ? [
          {
            key: 'compare',
            label: `Compare ${selectedCount} photos`,
            onSelect: onCompare,
          },
        ]
      : []),
    ...(keepOnPhone
      ? [
          {
            key: 'keep',
            icon: <ImportIcon className="h-5 w-5" aria-hidden="true" />,
            ...keepOnPhone,
          },
        ]
      : []),
    {
      key: 'slideshow',
      shortcut: 'S',
      label: selectedCount > 1 ? `Slideshow of ${selectedCount} photos` : 'Slideshow',
      icon: <PlayIcon className="h-5 w-5" aria-hidden="true" />,
      onSelect: () => onSlideshow?.(),
      disabled: !onSlideshow,
    },
    // Phones have no room for menus of their own.
    ...(compact ? apart(shares) : []),
    ...(compact && !actionsInBar ? apart(photoItems(actions)) : []),
    ...(photoOpen
      ? []
      : [
          {
            key: 'stack',
            separated: true,
            label: 'Stack RAW pairs',
            icon: <StackIcon className="h-5 w-5" />,
            onSelect: () => onToggleStackPairs(!stackPairsEnabled),
            disabled: stackTogglePending,
            checked: stackPairsEnabled,
          },
        ]),
    {
      key: 'next-after-rating',
      separated: photoOpen,
      label: 'Next photo after rating',
      icon: <ChevronRightIcon className="h-5 w-5" />,
      onSelect: () => onNextAfterRatingChange?.(!nextAfterRating),
      checked: nextAfterRating,
    },
    ...(compact
      ? []
      : [
          {
            key: 'shortcuts',
            shortcut: '?',
            separated: true,
            label: 'Keyboard shortcuts',
            icon: <ShortcutIcon className="h-5 w-5" />,
            onSelect: () => setShortcutsOpen(true),
          },
        ]),
    {
      key: 'settings',
      separated: compact,
      label: 'Settings',
      icon: <SettingsIcon className="h-5 w-5" />,
      onSelect: onOpenSettings,
    },
    ...(photoOpen
      ? []
      : [
          {
            key: 'help',
            label: 'User guide',
            icon: <HelpIcon className="h-5 w-5" />,
            onSelect: openHelp,
          },
        ]),
    ...(onLogout && !photoOpen
      ? [
          {
            key: 'logout',
            separated: true,
            label: 'Log out',
            icon: <LogoutIcon className="h-5 w-5" />,
            onSelect: onLogout,
          },
        ]
      : []),
  ]
  const menuItems = usable(allItems)

  const toggleFilters = () => {
    if (filtersOpen) {
      closeFilters()
      return
    }
    setFiltersOpen(true)
    syncFiltersAnchor()
  }

  usePageTitle(projectName)

  const title = editing ? (
    <div className="relative min-w-0 flex-1">
      <input
        ref={inputRef}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleTitleKey}
        onBlur={handleBlur}
        disabled={renamePending}
        aria-label="Project name"
        className="h-10 w-full max-w-md rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-4 text-sm font-semibold text-[var(--text,#1F1E1B)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring,#C78772)]"
      />
      {renameError ? (
        <span
          role="alert"
          className="absolute left-0 top-full z-10 mt-1 rounded-lg bg-[var(--surface,#FFFFFF)] px-2 py-1 text-xs text-[var(--danger,#C73A37)] shadow"
        >
          {renameError}
        </span>
      ) : null}
    </div>
  ) : (
    <h1 className={`flex min-w-0 ${compact ? 'flex-1' : ''}`}>
      <button
        type="button"
        onClick={startEditing}
        title="Rename project"
        className={`min-w-0 truncate rounded-lg px-2 text-left font-semibold text-[var(--text,#1F1E1B)] hover:bg-[var(--surface-hover,#F4EBDD)] ${compact ? 'min-h-11 flex-1 text-[15px]' : 'h-9 text-sm'}`}
      >
        {compact && photoPosition ? (
          <>
            {/* Phones enlarge the text, and lines with a fixed height would cut it off. */}
            <span className="block truncate leading-tight">{projectName}</span>
            <span className="block text-xs font-normal leading-tight text-[var(--text-muted,#6B645B)]">
              {photoPosition}
            </span>
          </>
        ) : (
          projectName
        )}
      </button>
    </h1>
  )

  const dialogs = (
    <>
      {filtersOpen ? (
        <FiltersDialog
          controls={filters}
          onReset={() => {
            onResetFilters()
            closeFilters()
          }}
          onClose={closeFilters}
          anchorRect={filtersAnchorRect}
        />
      ) : null}
      {shortcutsOpen ? <ShortcutsDialog onClose={() => setShortcutsOpen(false)} /> : null}
    </>
  )

  if (compact) {
    return (
      <header className="safe-top z-40 flex-shrink-0 border-b border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
        <div className="safe-x">
          <div className="flex h-14 items-center gap-1.5 px-2">
            <button
              type="button"
              onClick={onBack}
              className="icon-button"
              aria-label={backLabel}
              title={backLabel}
            >
              <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
            </button>
            {title}
            {/* Filters belong to the list of the photos. */}
            {photoPosition ? null : (
              <button
                type="button"
                ref={filtersButtonRef}
                onClick={toggleFilters}
                className="icon-button relative"
                aria-haspopup="dialog"
                aria-expanded={filtersOpen}
                aria-label={filterLabel}
                title={filterLabel}
              >
                <FilterIcon className="h-5 w-5" aria-hidden="true" />
                {filterCount ? (
                  <span className="absolute -right-0.5 -top-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-contrast">
                    {filterCount}
                  </span>
                ) : null}
              </button>
            )}
            {resetInHeader && filterCount && !photoPosition ? (
              <ClearFiltersButton onClear={onResetFilters} />
            ) : null}
            <ProgressSlot />
            <SaveStatus compact />
            <AgentButton compact />
            <OverflowMenu items={menuItems} />
          </div>
        </div>
        {dialogs}
      </header>
    )
  }

  const viewButtonClasses = (target: 'grid' | 'detail') =>
    `inline-flex h-9 ${narrow ? 'w-14' : 'w-[72px]'} items-center justify-center text-[13px] font-medium transition-colors ${
      view === target
        ? 'bg-[var(--sand-100,#F3EBDD)] text-[var(--text,#1F1E1B)]'
        : 'text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]'
    }`
  const pillLabel = narrow ? 'sr-only' : undefined
  const pillClasses = `${narrow ? 'min-w-9 px-2' : 'px-4'} inline-flex h-9 flex-shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[13px] font-medium text-[var(--text,#1F1E1B)] transition-colors hover:border-[var(--text-muted,#6B645B)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring,#C78772)] disabled:cursor-not-allowed disabled:opacity-50`

  return (
    <header className="z-40 flex-shrink-0 border-b border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
      <div className={`flex h-16 w-full items-center px-4 ${narrow ? 'gap-2' : 'gap-3'}`}>
        <nav
          className="flex min-w-0 flex-1 items-center gap-2 text-sm text-[var(--text-muted,#6B645B)]"
          aria-label="Breadcrumb"
        >
          {narrow ? null : <StoneTrailLogo className="shrink-0" showLabel={false} />}
          <button
            type="button"
            onClick={onBack}
            data-testid="topbar-back"
            className="whitespace-nowrap rounded-lg px-1 font-medium transition-colors hover:text-[var(--text,#1F1E1B)]"
          >
            Projects
          </button>
          <ChevronRightIcon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
          {title}
        </nav>
        <ProgressSlot />
        <SaveStatus />
        {view === 'grid' && (room === null || room >= 1200) ? (
          <label
            data-testid="top-bar-size-control"
            className="hidden h-9 w-[140px] flex-shrink-0 items-center gap-2 text-[12px] font-medium text-[var(--text-muted,#6B645B)] xl:flex"
          >
            Size
            <input
              type="range"
              min={minGridSize}
              max={Math.max(240, minGridSize + 80)}
              value={gridSize}
              onChange={(event) => onGridSizeChange(Number(event.target.value))}
              // The arrow keys belong to the photos again.
              onPointerUp={(event) => event.currentTarget.blur()}
              aria-label="Thumbnail size"
              className="h-1.5 min-w-0 flex-1 accent-[var(--text,#1F1E1B)]"
            />
          </label>
        ) : null}
        <div
          role="group"
          aria-label="View"
          className="inline-flex flex-shrink-0 items-center overflow-hidden rounded-full border border-[var(--border,#E1D3B9)]"
        >
          <button
            type="button"
            className={`${viewButtonClasses('grid')} border-r border-[var(--border,#E1D3B9)]`}
            onClick={() => onChangeView('grid')}
            aria-pressed={view === 'grid'}
            data-testid="topbar-view-grid"
          >
            Grid
          </button>
          <button
            type="button"
            className={viewButtonClasses('detail')}
            onClick={() => onChangeView('detail')}
            aria-pressed={view === 'detail'}
            data-testid="topbar-view-detail"
          >
            Detail
          </button>
        </div>
        {onToggleFilmStudio ? (
          <button
            type="button"
            onClick={onToggleFilmStudio}
            aria-pressed={filmStudio}
            aria-label="Film studio"
            title="Film studio: develop scans of negatives and slides (N)"
            className={`${pillClasses} max-2xl:w-9 max-2xl:px-0 ${
              filmStudio ? 'border-[var(--primary,#A56A4A)]! bg-[var(--sand-100,#F3EBDD)]!' : ''
            }`}
            data-testid="topbar-film-studio"
          >
            <FilmIcon className="h-4 w-4" />
            <span className="max-2xl:hidden">Film studio</span>
          </button>
        ) : null}
        <button
          type="button"
          ref={filtersButtonRef}
          onClick={toggleFilters}
          className={`${pillClasses} ${filterCount ? 'border-primary! bg-surface-muted!' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={filtersOpen}
          title={filterLabel}
          data-testid="topbar-filters"
        >
          <FilterIcon className="h-4 w-4" aria-hidden="true" />
          <span className={pillLabel}>Filters</span>
          {filterCount ? (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-contrast">
              {filterCount}
            </span>
          ) : null}
        </button>
        {onCompare && !narrow ? (
          <button
            type="button"
            onClick={onCompare}
            className={pillClasses}
            title="Compare the selected photos (Shift + C)"
          >
            Compare
            <CountBadge count={selectedCount} />
          </button>
        ) : null}
        {onQuickFix ? (
          <OverflowMenu
            label="Automatic corrections"
            items={AUTO_ACTIONS.map(({ key, label }) => ({
              key,
              label,
              separated: key === 'all',
              onSelect: () => onQuickFix(key),
            }))}
            trigger={{
              content: (
                <>
                  <WandIcon className="h-4 w-4" aria-hidden="true" />
                  <span className={pillLabel}>Auto</span>
                </>
              ),
              className: pillClasses,
            }}
            disabled={!canExport}
          />
        ) : null}
        <button
          type="button"
          onClick={onOpenExport}
          disabled={!canExport}
          className={pillClasses}
          title={
            canExport
              ? `Export ${selectedCount} photo${selectedCount === 1 ? '' : 's'}`
              : 'Select at least one photo to export'
          }
          data-testid="topbar-export"
        >
          <ExportIcon className="h-4 w-4" aria-hidden="true" />
          <span className={pillLabel}>Export</span>
          {canExport ? <CountBadge count={selectedCount} /> : null}
        </button>
        {shares.length ? (
          <OverflowMenu
            label="Share and print"
            items={shares}
            trigger={{
              content: (
                <>
                  <LinkIcon className="h-4 w-4" aria-hidden="true" />
                  <span className={pillLabel}>Share</span>
                </>
              ),
              className: pillClasses,
            }}
          />
        ) : null}
        <AgentButton compact={narrow} />
        <OverflowMenu items={menuItems} />
      </div>
      {dialogs}
    </header>
  )
}

function UndoIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M8.5 5 4.5 9l4 4M4.5 9H14a5.5 5.5 0 0 1 0 11h-4" />
    </svg>
  )
}

function WandIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="m4 20 11-11M13 7l4 4M18 3v4M16 5h4M7 4v3M5.5 5.5h3M19 14v3M17.5 15.5h3" />
    </svg>
  )
}

function MoonIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" />
    </svg>
  )
}

export function FiltersDialog({
  controls,
  onReset,
  onClose,
  anchorRect,
}: {
  controls: WorkspaceFilterControls
  onReset: () => void
  onClose: () => void
  anchorRect?: DOMRect | null
}) {
  const showButton = (className: string) => (
    <button
      type="button"
      onClick={onClose}
      className={`h-11 rounded-full bg-[var(--primary,#A56A4A)] px-5 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)] ${className}`}
    >
      {controls.resultCount
        ? `Show ${countLabel(controls.resultCount)}${controls.resultsSoFar ?? ''}`
        : `No photos match${controls.resultsSoFar ?? ''}`}
    </button>
  )
  return (
    <OverlayDialog
      id={FILTERS_DIALOG_ID}
      title="Filters"
      onClose={onClose}
      headerAction={
        <>
          <button
            type="button"
            onClick={onReset}
            className="h-11 px-2 text-[13px] font-medium text-[var(--river-500,#6B7C7A)] hover:underline lg:h-9"
          >
            Reset
          </button>
          {/* A phone on its side has no height to spare for a footer. */}
          {showButton('hidden short:block')}
        </>
      }
      footer={showButton('w-full lg:h-9')}
      anchorRect={anchorRect}
    >
      {controls.dateFilterActive ? (
        <div className="mb-3 rounded-xl border border-[var(--border,#E1D3B9)] bg-[var(--sand-50,#FBF7EF)] px-3 py-2">
          <div className="text-[11px] font-semibold text-[var(--text,#1F1E1B)]">Date</div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-muted,#6B645B)]">
            <span className="truncate">{controls.selectedDayLabel ?? 'Custom date range'}</span>
            <button
              type="button"
              onClick={() => {
                controls.clearDateFilter()
                onClose()
              }}
              className="font-medium text-[var(--river-500,#6B7C7A)] hover:underline"
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}
      <div className="space-y-3 short:grid short:grid-cols-2 short:items-start short:gap-x-6 short:gap-y-3 short:space-y-0">
        <PhotoFinderFields finder={controls.finder} />
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-[var(--text-muted,#6B645B)]">
            Rating
          </div>
          <MinStarRow value={controls.minStars} onChange={controls.setMinStars} />
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-[var(--text-muted,#6B645B)]">
            Color
          </div>
          <ColorFilter value={controls.filterColor} onChange={controls.setFilterColor} />
        </div>
        <div className="grid grid-cols-2 gap-2 text-[13px]">
          <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border,#E1D3B9)] px-4 lg:min-h-9">
            <input
              type="checkbox"
              checked={controls.showJPEG}
              onChange={(event) => controls.setShowJPEG(event.target.checked)}
              className="accent-[var(--text,#1F1E1B)]"
            />
            JPEG
          </label>
          <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border,#E1D3B9)] px-4 lg:min-h-9">
            <input
              type="checkbox"
              checked={controls.showRAW}
              onChange={(event) => controls.setShowRAW(event.target.checked)}
              className="accent-[var(--text,#1F1E1B)]"
            />
            RAW
          </label>
          <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border,#E1D3B9)] px-4 lg:min-h-9">
            <input
              type="checkbox"
              checked={controls.showVideos}
              onChange={(event) => controls.setShowVideos(event.target.checked)}
              className="accent-[var(--text,#1F1E1B)]"
            />
            Videos
          </label>
          <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border,#E1D3B9)] px-4 lg:min-h-9">
            <input
              type="checkbox"
              checked={controls.showExports}
              onChange={(event) => controls.setShowExports(event.target.checked)}
              className="accent-[var(--text,#1F1E1B)]"
            />
            Exports
          </label>
          <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border,#E1D3B9)] px-4 lg:min-h-9">
            <input
              type="checkbox"
              checked={controls.onlyPicked}
              onChange={(event) => controls.setOnlyPicked(event.target.checked)}
              className="accent-[var(--text,#1F1E1B)]"
            />
            Picks only
          </label>
          <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border,#E1D3B9)] px-4 lg:min-h-9">
            <input
              type="checkbox"
              checked={controls.hideRejected}
              onChange={(event) => controls.setHideRejected(event.target.checked)}
              className="accent-[var(--text,#1F1E1B)]"
            />
            Hide rejects
          </label>
        </div>
      </div>
    </OverlayDialog>
  )
}

function MinStarRow({
  value,
  onChange,
}: {
  value: 0 | 1 | 2 | 3 | 4 | 5
  onChange: (v: 0 | 1 | 2 | 3 | 4 | 5) => void
}) {
  const stars = [0, 1, 2, 3, 4, 5] as const
  return (
    <div
      className="flex overflow-hidden rounded-full border border-[var(--border,#E1D3B9)]"
      role="group"
      aria-label="Minimum rating"
    >
      {stars.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={value === s}
          className={`inline-flex h-11 flex-1 items-center justify-center gap-0.5 text-[13px] font-medium lg:h-9 ${
            value === s
              ? 'bg-[var(--sand-100,#F3EBDD)] text-[var(--text,#1F1E1B)]'
              : 'text-[var(--text-muted,#6B645B)]'
          }`}
          onClick={() => onChange(s)}
          aria-label={s === 0 ? 'Any rating' : `At least ${s} star${s === 1 ? '' : 's'}`}
        >
          {s === 0 ? (
            'All'
          ) : (
            <>
              {s}
              <StarIcon filled className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      ))}
    </div>
  )
}

function ColorFilter({
  value,
  onChange,
}: {
  value: 'Any' | ColorTag
  onChange: (v: 'Any' | ColorTag) => void
}) {
  const options: Array<'Any' | ColorTag> = [
    'Any',
    'Red',
    'Yellow',
    'Green',
    'Blue',
    'Purple',
    'None',
  ]
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Color label">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          aria-label={option === 'None' ? 'No color label' : option}
          title={option === 'None' ? 'No color label' : option}
          onClick={() => onChange(option)}
          className={`inline-flex h-11 min-w-11 items-center justify-center rounded-full border text-[13px] font-medium lg:h-9 lg:min-w-9 ${
            value === option ? 'border-[var(--text,#1F1E1B)]' : 'border-transparent'
          } ${option === 'Any' ? 'px-3' : ''}`}
        >
          {option === 'Any' ? (
            'Any'
          ) : (
            <span
              className="h-6 w-6 rounded-full border border-[var(--border-strong,#C8BFAF)] lg:h-5 lg:w-5"
              style={{ backgroundColor: COLOR_MAP[option] }}
            />
          )}
        </button>
      ))}
    </div>
  )
}
