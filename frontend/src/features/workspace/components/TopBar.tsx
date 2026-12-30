import ViewSegments from '../../../components/ViewSegments'
import { PhoneIcon } from '../../../shared/icons/PhoneIcon'
import { canDo } from '../../../shared/library'
import SourceSelect from '../../../components/SourceSelect'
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
import { usePageFrom, useRoomBesideAgent } from '../../agent/agentSize'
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
import { countLabel } from '../../hub/utils'
import { ClearFiltersButton } from '../../../components/ActiveFilters'
import SaveStatus from '../../../components/SaveStatus'
import { WorkspaceFilterControls, ColorTag } from '../types'
import { apart, photoItems, shareItems, slideshowLabel, type PhotoActions } from './photoActions'
import PhotoFinderFields from './PhotoFinderFields'
import { OverlayDialog, CountBadge, StarIcon } from './Common'
import { COLOR_MAP } from '../utils'
import { AUTO_ACTIONS, type QuickFixAction } from '../autoActions'
import { count, t } from '../../../shared/i18n'
import { colorName } from '../../../shared/colorName'
import { CommentIcon } from '../../../shared/icons/FeedbackIcons'
import LoadFailed from '../../../components/LoadFailed'
import { ClientFeedbackFilters } from '../../galleries/ClientFeedbackFilters'
import { FeedbackSync } from '../../galleries/FeedbackSync'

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
  backLabel = t('Back to projects'),
  onQuickFix,
  keepOnPhone,
  onPhonePhotos,
  onUndo,
  analogTools = false,
  onToggleAnalogTools,
  onDevelopFilm,
  onSlideshow,
  waiting = false,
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
  keepOnPhone?: {
    label: string
    disabled: boolean
    onSelect: () => void
    /** Only the small pictures. */
    onSmall?: () => void
  }
  /** Makes or changes the rule of the backup for this project. Only in the app. */
  onPhonePhotos?: () => void
  /** Phones have no undo key; the Edit panel has its own buttons. */
  onUndo?: () => void
  /** Whether the tools for scans of film are offered. */
  analogTools?: boolean
  /** Undefined if the server cannot remember it. */
  onToggleAnalogTools?: () => void
  /** Turns the selected scans into photos. */
  onDevelopFilm?: () => void
  /** Undefined while there are no photos to show. */
  onSlideshow?: () => void
  /** While somebody crops, the buttons that change photos keep their place and do nothing. */
  waiting?: boolean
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

  const filterLabel = filterCount
    ? t('Filters, {filterCount} active', { filterCount })
    : t('Filters')
  const compact = layout === 'mobile'
  const narrow = !usePageFrom(1180) && !compact
  const room = useRoomBesideAgent()
  // Before the name of the project is cut to a few letters.
  const roomy = usePageFrom(1400)
  const wide = usePageFrom(1680)
  const canExport = selectedCount > 0

  const shares = shareItems(actions)
  /** As on the start page, where there is room for it. */
  const settingsInHeader = !compact && !narrow
  /** A phone shows what belongs to the open photo, and the rest over all photos. */
  const photoOpen = compact && photoPosition !== undefined

  const galleries = filters.clients?.galleries.length ? (
    <ProjectGalleries clients={filters.clients} />
  ) : null

  const menuItems: OverflowMenuItem[] = [
    ...(compact && onUndo
      ? [
          {
            key: 'undo',
            label: t('Undo last edit'),
            icon: <UndoIcon className="h-5 w-5" aria-hidden="true" />,
            onSelect: onUndo,
          },
        ]
      : []),
    ...(compact && onQuickFix
      ? [
          {
            key: 'quick-fix',
            label: t('Auto'),
            icon: <WandIcon className="h-5 w-5" />,
            onSelect: () => onQuickFix('all'),
            disabled: waiting || !canExport,
          },
        ]
      : []),
    ...(compact && onDevelopFilm
      ? [
          {
            key: 'develop-film',
            label: t('Develop film scans'),
            icon: <FilmIcon className="h-5 w-5" />,
            onSelect: onDevelopFilm,
            disabled: waiting || !canExport,
          },
        ]
      : []),
    ...(keepOnPhone
      ? [
          {
            key: 'keep',
            icon: <ImportIcon className="h-5 w-5" aria-hidden="true" />,
            label: keepOnPhone.label,
            disabled: keepOnPhone.disabled,
            onSelect: keepOnPhone.onSelect,
          },
          ...(keepOnPhone.onSmall
            ? [
                {
                  key: 'keep-small',
                  icon: <ImportIcon className="h-5 w-5" aria-hidden="true" />,
                  label: t('Keep small on this phone, to look at'),
                  disabled: keepOnPhone.disabled,
                  onSelect: keepOnPhone.onSmall,
                },
              ]
            : []),
        ]
      : []),
    ...(onPhonePhotos
      ? [
          {
            key: 'phone-photos',
            label: t('Photos of this phone'),
            icon: <PhoneIcon className="h-5 w-5" />,
            onSelect: onPhonePhotos,
          },
        ]
      : []),
    {
      key: 'slideshow',
      shortcut: 'S',
      label: slideshowLabel(actions),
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
            label: t('Stack RAW and JPEG pairs'),
            icon: <StackIcon className="h-5 w-5" />,
            onSelect: () => onToggleStackPairs(!stackPairsEnabled),
            disabled: stackTogglePending,
            checked: stackPairsEnabled,
          },
        ]),
    {
      key: 'next-after-rating',
      separated: photoOpen,
      label: t('Next photo after rating'),
      icon: <ChevronRightIcon className="h-5 w-5" />,
      onSelect: () => onNextAfterRatingChange?.(!nextAfterRating),
      checked: nextAfterRating,
    },
    ...(onToggleAnalogTools
      ? [
          {
            key: 'analog',
            label: t('Analog photography'),
            icon: <FilmIcon className="h-5 w-5" />,
            onSelect: onToggleAnalogTools,
            checked: analogTools,
          },
        ]
      : []),
    ...(compact
      ? []
      : [
          {
            key: 'shortcuts',
            shortcut: '?',
            separated: true,
            label: t('Keyboard shortcuts'),
            icon: <ShortcutIcon className="h-5 w-5" />,
            onSelect: () => setShortcutsOpen(true),
          },
        ]),
    ...(settingsInHeader
      ? []
      : [
          {
            key: 'settings',
            separated: compact,
            label: t('Settings'),
            icon: <SettingsIcon className="h-5 w-5" />,
            onSelect: onOpenSettings,
          },
        ]),
    ...(photoOpen
      ? []
      : [
          {
            key: 'help',
            label: t('User guide'),
            icon: <HelpIcon className="h-5 w-5" />,
            onSelect: openHelp,
          },
        ]),
    ...(onLogout && !photoOpen
      ? [
          {
            key: 'logout',
            separated: true,
            label: t('Log out'),
            icon: <LogoutIcon className="h-5 w-5" />,
            onSelect: onLogout,
          },
        ]
      : []),
  ]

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
        aria-label={t('Project name')}
        className="field field--search field--compact max-w-md font-semibold"
      />
      {renameError ? (
        <span
          role="alert"
          className="field-error absolute left-0 top-full z-10 rounded-lg bg-surface px-2 py-1 shadow"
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
        title={t('Rename project')}
        className={`min-w-0 rounded-lg px-2 text-left text-[var(--text,#1F1E1B)] hover:bg-[var(--surface-hover,#F4EBDD)] ${compact ? 'phone-title phone-title--project min-h-11 flex-1' : 'h-9 truncate text-sm font-semibold'}`}
      >
        {compact && photoPosition ? (
          <>
            {/* Phones enlarge the text, and lines with a fixed height would cut it off. */}
            <span className="block truncate leading-tight">{projectName}</span>
            <span className="block text-[0.8em] font-normal leading-tight text-[var(--text-muted,#6B645B)]">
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
          <div className="phone-bar flex h-14 items-center gap-1.5 px-2">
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
            {photoPosition ? null : galleries}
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
                  <span className="badge badge--news absolute -right-0.5 -top-0.5">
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

  const pillLabel = narrow ? 'sr-only' : undefined
  const pillClasses = `btn btn--secondary btn--compact whitespace-nowrap ${narrow ? 'min-w-9 px-2' : ''}`

  return (
    <header className="z-40 flex-shrink-0 border-b border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
      <div className={`wide-bar flex h-16 w-full items-center px-4 ${narrow ? 'gap-2' : 'gap-3'}`}>
        <nav
          className="flex min-w-0 flex-1 items-center gap-2 text-sm text-[var(--text-muted,#6B645B)]"
          aria-label={t('Breadcrumb')}
        >
          {narrow ? null : <StoneTrailLogo className="shrink-0" showLabel={false} />}
          <button
            type="button"
            onClick={onBack}
            data-testid="topbar-back"
            className="btn btn--plain btn--compact px-2"
          >
            {t('Projects')}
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
            {t('Size')}
            <input
              type="range"
              min={minGridSize}
              max={Math.max(240, minGridSize + 80)}
              value={gridSize}
              onChange={(event) => onGridSizeChange(Number(event.target.value))}
              // The arrow keys belong to the photos again.
              onPointerUp={(event) => event.currentTarget.blur()}
              aria-label={t('Thumbnail size')}
              className="h-1.5 min-w-0 flex-1 accent-[var(--text,#1F1E1B)]"
            />
          </label>
        ) : null}
        <ViewSegments
          label={t('View')}
          options={[
            { value: 'grid', label: t('Grid'), testId: 'topbar-view-grid' },
            { value: 'detail', label: t('Detail'), testId: 'topbar-view-detail' },
          ]}
          value={view}
          onChange={onChangeView}
        />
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
          <span className={pillLabel}>{t('Filters')}</span>
          {filterCount ? <span className="badge badge--news">{filterCount}</span> : null}
        </button>
        {galleries}
        {onQuickFix ? (
          <OverflowMenu
            label={t('Automatic corrections')}
            items={[
              ...AUTO_ACTIONS.map(({ key, label }) => ({
                key: key as string,
                label,
                separated: key === 'all',
                onSelect: () => onQuickFix(key),
              })),
              ...(onDevelopFilm
                ? [
                    {
                      key: 'develop-film',
                      label: t('Develop film scans'),
                      separated: true,
                      onSelect: onDevelopFilm,
                    },
                  ]
                : []),
            ]}
            trigger={{
              content: (
                <>
                  <WandIcon className="h-4 w-4" aria-hidden="true" />
                  <span className={pillLabel}>{t('Auto')}</span>
                </>
              ),
              className: pillClasses,
            }}
            disabled={waiting || !canExport}
          />
        ) : null}
        <button
          type="button"
          onClick={onOpenExport}
          disabled={!canExport}
          className={pillClasses}
          title={
            canExport
              ? count(selectedCount, 'Export {n} photo', 'Export {n} photos')
              : t('Select at least one photo to export')
          }
          data-testid="topbar-export"
        >
          <ExportIcon className="h-4 w-4" aria-hidden="true" />
          <span className={pillLabel}>{t('Export')}</span>
          {canExport ? <CountBadge count={selectedCount} /> : null}
        </button>
        {shares.length ? (
          <OverflowMenu
            label={t('Share and print')}
            items={shares}
            trigger={{
              content: (
                <>
                  <LinkIcon className="h-4 w-4" aria-hidden="true" />
                  <span className={pillLabel}>{t('Share')}</span>
                </>
              ),
              className: pillClasses,
            }}
          />
        ) : null}
        <AgentButton compact={!roomy} />
        {settingsInHeader ? (
          <button
            type="button"
            onClick={onOpenSettings}
            className={`${pillClasses} ${wide ? '' : 'w-9 px-0!'}`}
            aria-label={t('Settings')}
            title={t('Settings')}
          >
            <SettingsIcon className="h-4 w-4" aria-hidden="true" />
            {wide ? t('Settings') : null}
          </button>
        ) : null}
        <OverflowMenu items={menuItems} />
      </div>
      {dialogs}
    </header>
  )
}

function ProjectGalleries({
  clients,
}: {
  clients: NonNullable<WorkspaceFilterControls['clients']>
}) {
  const { galleries, openGallery } = clients
  const news = galleries.filter((gallery) => gallery.selection_new).length
  const label = news
    ? count(news, 'New feedback in {n} gallery', 'New feedback in {n} galleries')
    : t('Shared galleries')
  const trigger = {
    className: 'icon-button relative',
    content: (
      <>
        <CommentIcon className="h-5 w-5" />
        {news ? (
          <span className="badge badge--news absolute -right-0.5 -top-0.5">{news}</span>
        ) : null}
      </>
    ),
  }
  return galleries.length === 1 ? (
    <button
      type="button"
      className={trigger.className}
      title={label}
      aria-label={label}
      onClick={() => openGallery(galleries[0].id)}
    >
      {trigger.content}
    </button>
  ) : (
    <OverflowMenu
      label={label}
      trigger={trigger}
      items={galleries.map((gallery) => ({
        key: gallery.id,
        label: gallery.title,
        hint: gallery.selection_new ? t('New feedback') : undefined,
        onSelect: () => openGallery(gallery.id),
      }))}
    />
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
    <button type="button" onClick={onClose} className={`btn btn--primary ${className}`}>
      {controls.resultCount === null
        ? t('Show photos')
        : controls.resultCount
          ? t('Show {value}{value2}', {
              value: countLabel(controls.resultCount),
              value2: controls.resultsSoFar ?? '',
            })
          : t('No photos match{value}', { value: controls.resultsSoFar ?? '' })}
    </button>
  )
  return (
    <OverlayDialog
      id={FILTERS_DIALOG_ID}
      title={t('Filters')}
      onClose={onClose}
      headerAction={
        <>
          <button
            type="button"
            onClick={onReset}
            className="btn btn--plain btn--compact whitespace-nowrap"
          >
            {t('Clear all')}
          </button>
          {/* A phone on its side has no height to spare for a footer. */}
          {showButton('hidden short:inline-flex')}
        </>
      }
      footer={showButton('w-full')}
      anchorRect={anchorRect}
    >
      {controls.dateFilterActive ? (
        <div className="mb-3 rounded-xl border border-[var(--border,#E1D3B9)] bg-[var(--sand-50,#FBF7EF)] px-3 py-2">
          <div className="text-[11px] font-semibold text-[var(--text,#1F1E1B)]">{t('Date')}</div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-muted,#6B645B)]">
            <span className="truncate">{controls.selectedDateLabel ?? t('Custom date range')}</span>
            <button
              type="button"
              onClick={() => {
                controls.clearDateFilter()
                onClose()
              }}
              className="btn btn--plain btn--compact"
            >
              {t('Clear')}
            </button>
          </div>
        </div>
      ) : null}
      <div className="space-y-3 short:grid short:grid-cols-2 short:items-start short:gap-x-6 short:gap-y-3 short:space-y-0">
        {canDo('search') ? <PhotoFinderFields finder={controls.finder} /> : null}
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-[var(--text-muted,#6B645B)]">
            {t('Rating')}
          </div>
          <MinStarRow value={controls.minStars} onChange={controls.setMinStars} />
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-[var(--text-muted,#6B645B)]">
            {t('Color')}
          </div>
          <ColorFilter value={controls.filterColor} onChange={controls.setFilterColor} />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Type')}>
          <FilterChip on={controls.showJPEG} onChange={controls.setShowJPEG}>
            {'JPEG'}
          </FilterChip>
          <FilterChip on={controls.showRAW} onChange={controls.setShowRAW}>
            {'RAW'}
          </FilterChip>
          <FilterChip on={controls.showVideos} onChange={controls.setShowVideos}>
            {t('Videos')}
          </FilterChip>
          <FilterChip on={controls.showExports} onChange={controls.setShowExports}>
            {t('Exports')}
          </FilterChip>
        </div>
        <div className="flex flex-wrap gap-2">
          <FilterChip on={controls.onlyPicked} onChange={controls.setOnlyPicked}>
            {t('Picks only')}
          </FilterChip>
          <FilterChip on={controls.hideRejected} onChange={controls.setHideRejected}>
            {t('Hide rejects')}
          </FilterChip>
        </div>
        {controls.clients?.legacy ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('Shared galleries')}>
            <FilterChip
              on={controls.clients.filter.comment === 'open'}
              onChange={(on) => controls.clients?.change(on ? { comment: 'open' } : {})}
            >
              {t('Open requests')}
            </FilterChip>
            <FilterChip
              on={controls.clients.filter.comment === 'any'}
              onChange={(on) => controls.clients?.change(on ? { comment: 'any' } : {})}
            >
              {t('With comments')}
            </FilterChip>
            <FilterChip
              on={Boolean(controls.clients.filter.chosen)}
              onChange={(on) => controls.clients?.change(on ? { chosen: true } : {})}
            >
              {t('Selected by the client')}
            </FilterChip>
          </div>
        ) : controls.clients ? (
          <div className="space-y-3 short:col-span-2">
            <ClientFeedbackFilters
              value={controls.clients.filter}
              onChange={controls.clients.change}
              galleries={controls.clients.galleries}
            />
            <FeedbackSync
              galleries={controls.clients.galleries}
              galleryId={controls.clients.filter.gallery}
            />
          </div>
        ) : null}
        {controls.clientError && controls.clients ? (
          <LoadFailed onRetry={controls.clients.retry}>
            {controls.clients.legacy
              ? t('Client comments could not be updated. {message}', {
                  message: controls.clientError,
                })
              : controls.clientError}
          </LoadFailed>
        ) : null}
        {controls.hasPhonePhotos || controls.source ? (
          <SourceSelect
            label={canDo('server') ? t('Phone photos') : t('Kind', undefined, 'photo')}
            value={controls.source}
            onChange={controls.setSource}
            className="field field--compact"
          />
        ) : null}
      </div>
    </OverlayDialog>
  )
}

function FilterChip({
  on,
  onChange,
  children,
}: {
  on: boolean
  onChange: (on: boolean) => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className="chip max-lg:min-h-control"
    >
      {children}
    </button>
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
      // On a phone on its side, the column has no room for six choices of 44 px in a row.
      className="grid grid-cols-6 gap-1.5 max-lg:short:grid-cols-3"
      role="group"
      aria-label={t('Minimum rating')}
    >
      {stars.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={value === s}
          className="chip min-w-0 justify-center gap-0.5 px-1 max-lg:min-h-control"
          onClick={() => onChange(s)}
          aria-label={
            s === 0 ? t('Any rating') : count(s, 'At least {n} star', 'At least {n} stars')
          }
        >
          {s === 0 ? (
            t('All')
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
    <div className="flex flex-wrap gap-2" role="group" aria-label={t('Color label')}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          aria-label={option === 'None' ? t('No color label') : colorName(option)}
          title={option === 'None' ? t('No color label') : colorName(option)}
          onClick={() => onChange(option)}
          className={option === 'Any' ? 'chip max-lg:min-h-control' : 'color-swatch lg:h-9 lg:w-9'}
          style={option === 'Any' ? undefined : { backgroundColor: COLOR_MAP[option] }}
        >
          {option === 'Any' ? t('Any') : null}
        </button>
      ))}
    </div>
  )
}
