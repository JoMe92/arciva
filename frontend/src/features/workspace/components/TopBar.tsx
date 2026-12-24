import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react'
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
  ShortcutIcon,
  MergeIcon,
  PanoramaIcon,
  StackIcon,
} from './icons'
import { AgentButton } from '../../agent/Agent'
import { useNarrowPage, useRoomBesideAgent } from '../../agent/agentSize'
import LinkIcon from '../../../shared/icons/LinkIcon'
import MapIcon from '../../../shared/icons/MapIcon'
import TrashIcon from '../../../shared/icons/TrashIcon'
import LogoutIcon from '../../../shared/icons/LogoutIcon'
import { OverflowMenu, type OverflowMenuItem } from '../../../components/OverflowMenu'
import StoneTrailLogo from '../../../components/StoneTrailLogo'
import { useTheme } from '../../../shared/theme'
import { countLabel } from '../../hub/utils'
import { ClearFiltersButton } from '../../../components/ActiveFilters'
import { WorkspaceFilterControls, ColorTag } from '../types'
import PhotoFinderFields from './PhotoFinderFields'
import { OverlayDialog, CountBadge, StarIcon } from './Common'
import type { MergeKind } from '../../../shared/api/photoMerges'
import { COLOR_MAP } from '../utils'
import { AUTO_ACTIONS, type QuickFixAction } from '../autoActions'

const SHORTCUTS_LEGEND_ID = 'shortcuts-legend'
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
  selectedCount,
  onOpenExport,
  onOpenSettings,
  layout = 'desktop',
  onLogout,
  backLabel = 'Back to projects',
  onQuickFix,
  onOpenSocialExport,
  onCopyEdits,
  onPasteEdits,
  onPasteChosen,
  onUndo,
  onRemove,
  onTurn,
  onUpright,
  onChangeDate,
  onChangePlace,
  onChangeTexts,
  onCompare,
  onSlideshow,
  onPrint,
  onShareGallery,
  onMerge,
  stack,
  photoPosition,
}: {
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
  selectedCount: number
  onOpenExport: () => void
  onOpenSettings: () => void
  layout?: 'desktop' | 'mobile'
  onLogout?: () => void
  backLabel?: string
  onQuickFix?: (action: QuickFixAction) => void
  onOpenSocialExport?: () => void
  /** Undefined while there is nothing to copy or paste. */
  onCopyEdits?: () => void
  onPasteEdits?: () => void
  /** Asks which of the copied edits to paste. */
  onPasteChosen?: () => void
  /** Phones have no undo key; the Edit panel has its own buttons. */
  onUndo?: () => void
  /** Undefined while no photo is open or selected. */
  onRemove?: (target: 'project' | 'trash') => void
  /** Quarters of a full turn, clockwise. */
  onTurn?: (quarters: 1 | 3) => void
  onUpright?: () => void
  onChangeDate?: () => void
  onChangePlace?: () => void
  onChangeTexts?: () => void
  /** Undefined unless the selected photos can be compared. */
  onCompare?: () => void
  /** Undefined while there are no photos to show. */
  onSlideshow?: () => void
  onPrint?: () => void
  onShareGallery?: () => void
  /** Makes one photo out of the selected ones. */
  onMerge?: (kind: MergeKind) => void
  /** What can be done with stacks of the selected photos. */
  stack?: {
    onStack?: () => void
    onUnstack?: () => void
    onToggle?: () => void
    onPutOnTop?: () => void
    open: boolean
  }
  /** Which photo is open, on compact screens. */
  photoPosition?: string
}) {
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

  const allItems: OverflowMenuItem[] = [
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
            label: 'Auto enhance',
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
    ...(onOpenSocialExport
      ? [
          {
            key: 'canvas',
            label: 'Social media image',
            icon: <FrameIcon className="h-5 w-5" />,
            onSelect: onOpenSocialExport,
            disabled: !canExport,
          },
        ]
      : []),
    {
      key: 'slideshow',
      label: selectedCount > 1 ? `Slideshow of ${selectedCount} photos` : 'Slideshow',
      icon: <PlayIcon className="h-5 w-5" aria-hidden="true" />,
      onSelect: () => onSlideshow?.(),
      disabled: !onSlideshow,
    },
    {
      key: 'print',
      label: selectedCount > 1 ? `Print ${selectedCount} photos` : 'Print',
      icon: <PrintIcon className="h-5 w-5" aria-hidden="true" />,
      onSelect: () => onPrint?.(),
      disabled: !onPrint,
    },
    {
      key: 'share-gallery',
      label: selectedCount > 1 ? `Share gallery of ${selectedCount} photos` : 'Share gallery',
      icon: <LinkIcon className="h-5 w-5" />,
      onSelect: () => onShareGallery?.(),
      disabled: !onShareGallery,
    },
    {
      key: 'copy-edits',
      label: 'Copy edits',
      icon: <CopyIcon className="h-5 w-5" />,
      onSelect: () => onCopyEdits?.(),
      disabled: !onCopyEdits,
    },
    {
      key: 'paste-edits',
      label:
        onPasteEdits && selectedCount > 1
          ? `Paste edits to ${selectedCount} photos`
          : 'Paste edits',
      icon: <PasteIcon className="h-5 w-5" />,
      onSelect: () => onPasteEdits?.(),
      disabled: !onPasteEdits,
    },
    {
      key: 'paste-chosen',
      label: 'Paste some edits…',
      icon: <PasteIcon className="h-5 w-5" />,
      onSelect: () => onPasteChosen?.(),
      disabled: !onPasteChosen,
    },
    ...([3, 1] as const).map((quarters) => ({
      key: `turn-${quarters}`,
      separated: quarters === 3,
      label: quarters === 1 ? 'Turn right' : 'Turn left',
      icon: <TurnIcon left={quarters === 3} className="h-5 w-5" />,
      onSelect: () => onTurn?.(quarters),
      disabled: !onTurn,
    })),
    {
      key: 'upright',
      label: 'Turn upright',
      icon: <UprightIcon className="h-5 w-5" />,
      onSelect: () => onUpright?.(),
      disabled: !onUpright,
    },
    {
      key: 'date',
      label: 'Change capture date',
      icon: <CalendarIcon className="h-5 w-5" />,
      onSelect: () => onChangeDate?.(),
      disabled: !onChangeDate,
    },
    {
      key: 'place',
      label: 'Change place',
      icon: <MapIcon className="h-5 w-5" />,
      onSelect: () => onChangePlace?.(),
      disabled: !onChangePlace,
    },
    {
      key: 'texts',
      label: 'Title and keywords',
      icon: <LabelIcon className="h-5 w-5" />,
      onSelect: () => onChangeTexts?.(),
      disabled: !onChangeTexts,
    },
    {
      key: 'merge-hdr',
      separated: true,
      label: 'Merge to HDR',
      icon: <MergeIcon className="h-5 w-5" />,
      onSelect: () => onMerge?.('hdr'),
      disabled: !onMerge,
    },
    {
      key: 'merge-panorama',
      label: 'Merge to panorama',
      icon: <PanoramaIcon className="h-5 w-5" />,
      onSelect: () => onMerge?.('panorama'),
      disabled: !onMerge,
    },
    {
      key: 'make-stack',
      separated: true,
      label: `Stack ${selectedCount} photos`,
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onStack?.(),
      disabled: !stack?.onStack,
    },
    {
      key: 'open-stack',
      separated: !stack?.onStack,
      label: stack?.open ? 'Close stack' : 'Open stack',
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onToggle?.(),
      disabled: !stack?.onToggle,
    },
    {
      key: 'stack-top',
      label: 'Put on top of the stack',
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onPutOnTop?.(),
      disabled: !stack?.onPutOnTop,
    },
    {
      key: 'unstack',
      label: 'Dissolve stack',
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onUnstack?.(),
      disabled: !stack?.onUnstack,
    },
    {
      key: 'remove',
      separated: true,
      label: 'Remove from project',
      icon: <FolderMinusIcon className="h-5 w-5" />,
      onSelect: () => onRemove?.('project'),
      disabled: !onRemove,
    },
    {
      key: 'trash',
      label: 'Move to trash',
      icon: <TrashIcon className="h-5 w-5" />,
      onSelect: () => onRemove?.('trash'),
      disabled: !onRemove,
    },
    {
      key: 'stack',
      separated: true,
      label: 'Stack RAW pairs',
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => onToggleStackPairs(!stackPairsEnabled),
      disabled: stackTogglePending,
      checked: stackPairsEnabled,
    },
    {
      key: 'theme',
      label: 'Dark theme',
      icon: <MoonIcon className="h-5 w-5" />,
      onSelect: () => setPreference(mode === 'dark' ? 'light' : 'dark'),
      checked: mode === 'dark',
    },
    ...(compact
      ? []
      : [
          {
            key: 'shortcuts',
            label: 'Keyboard shortcuts',
            icon: <ShortcutIcon className="h-5 w-5" />,
            onSelect: () => setShortcutsOpen(true),
          },
        ]),
    {
      key: 'settings',
      label: 'Settings',
      icon: <SettingsIcon className="h-5 w-5" />,
      onSelect: onOpenSettings,
    },
    ...(onLogout
      ? [
          {
            key: 'logout',
            label: 'Log out',
            icon: <LogoutIcon className="h-5 w-5" />,
            onSelect: onLogout,
          },
        ]
      : []),
  ]
  // What cannot be done at the moment would only hide the rest.
  const menuItems = allItems.filter((item) => item.checked !== undefined || !item.disabled)

  const toggleFilters = () => {
    if (filtersOpen) {
      closeFilters()
      return
    }
    setFiltersOpen(true)
    syncFiltersAnchor()
  }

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
    <button
      type="button"
      onClick={startEditing}
      title="Rename project"
      className={`min-w-0 truncate rounded-lg px-2 text-left font-semibold text-[var(--text,#1F1E1B)] hover:bg-[var(--surface-hover,#F4EBDD)] ${compact ? 'h-11 flex-1 text-[15px]' : 'h-9 text-sm'}`}
    >
      {compact && photoPosition ? (
        <>
          <span className="block truncate leading-5">{projectName}</span>
          <span className="block text-xs font-normal leading-4 text-[var(--text-muted,#6B645B)]">
            {photoPosition}
          </span>
        </>
      ) : (
        projectName
      )}
    </button>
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
        {view === 'grid' && (room === null || room >= 1200) ? (
          <label
            data-testid="top-bar-size-control"
            className="hidden h-9 w-[180px] flex-shrink-0 items-center gap-2 text-[12px] font-medium text-[var(--text-muted,#6B645B)] xl:flex"
          >
            Size
            <input
              type="range"
              min={minGridSize}
              max={Math.max(240, minGridSize + 80)}
              value={gridSize}
              onChange={(event) => onGridSizeChange(Number(event.target.value))}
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

function CopyIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" {...props}>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2" />
      <path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" />
    </svg>
  )
}

function PasteIcon(props: React.SVGProps<SVGSVGElement>) {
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
      <rect x="5" y="5" width="14" height="15.5" rx="2" />
      <path d="M9 5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v1.5H9zM12 10v6.5m-2.5-2.5 2.5 2.5 2.5-2.5" />
    </svg>
  )
}

function FolderMinusIcon(props: React.SVGProps<SVGSVGElement>) {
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
      <path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h3.7l2 2.5h7.3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM9 13.5h6" />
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
      {controls.resultCount ? `Show ${countLabel(controls.resultCount)}` : 'No photos match'}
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

const SHORTCUTS: Array<{ keys: string; description: string }> = [
  { keys: 'G', description: 'Switch to the grid view' },
  { keys: 'D', description: 'Open detail view' },
  { keys: 'P', description: 'Toggle pick for the selection' },
  { keys: 'X', description: 'Reject the selected assets' },
  { keys: '1-5', description: 'Apply a star rating' },
  {
    keys: '6 / 7 / 8 / 9 / 0',
    description: 'Apply color labels (Red, Yellow, Green, Blue, Purple)',
  },
  { keys: 'C / V', description: 'Copy edits and paste them to the selection' },
  { keys: 'Shift + V', description: 'Choose which edits to paste' },
  { keys: 'F', description: 'Show only the photo' },
  { keys: 'Shift + C', description: 'Compare two to four selected photos' },
  { keys: 'S', description: 'Slideshow' },
  { keys: 'A', description: 'Open or close the assistant' },
  { keys: 'Ctrl + G', description: 'Stack the selected photos, with Shift dissolve the stack' },
  { keys: 'Shift + S', description: 'Open or close the stack' },
  { keys: 'Ctrl + A', description: 'Select all photos in the grid' },
  { keys: 'R / Shift + R', description: 'Turn the selection to the right or left' },
  { keys: 'Delete', description: 'Remove the selection from the project' },
  { keys: 'Hold B', description: 'Show the photo without edits' },
  { keys: 'Y', description: 'Show before and after side by side' },
  { keys: 'H', description: 'Show the histogram' },
  { keys: 'J', description: 'Mark lost highlights and shadows (with the histogram)' },
  { keys: 'Left / Right arrows', description: 'Move between photos' },
  { keys: 'Alt + [ / ]', description: 'Collapse or expand the date rail' },
]

export function ShortcutsDialog({
  onClose,
  anchorRect,
}: {
  onClose: () => void
  anchorRect?: DOMRect | null
}) {
  return (
    <OverlayDialog
      id={SHORTCUTS_LEGEND_ID}
      title="Keyboard shortcuts"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      anchorRect={anchorRect}
    >
      <ul className="grid gap-2 text-[11px] sm:grid-cols-2">
        {SHORTCUTS.map((shortcut) => (
          <li
            key={shortcut.keys}
            className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border,#E1D3B9)] bg-[var(--surface-subtle,#FBF7EF)] px-3 py-2"
          >
            <span className="font-mono text-[11px] text-[var(--text-muted,#6B645B)]">
              {shortcut.keys}
            </span>
            <span className="text-right text-[var(--text,#1F1E1B)]">{shortcut.description}</span>
          </li>
        ))}
      </ul>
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
