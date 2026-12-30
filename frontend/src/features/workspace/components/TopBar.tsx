import ThumbnailSize from '../../../components/ThumbnailSize'
import { useShortcuts } from '../../../shared/hooks/useShortcuts'
import ViewSegments from '../../../components/ViewSegments'
import { PhoneIcon } from '../../../shared/icons/PhoneIcon'
import { canDo } from '../../../shared/library'
import Field from '../../../components/Field'
import SourceSelect from '../../../components/SourceSelect'
import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react'
import ImportPhotosButton from '../../hub/components/ImportPhotosButton'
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
import { usePageFrom } from '../../agent/agentSize'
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
import { clearAndFocus, ClearFiltersButton } from '../../../components/ActiveFilters'
import SaveStatus from '../../../components/SaveStatus'
import { WorkspaceFilterControls, ColorTag } from '../types'
import {
  apart,
  photoItemGroups,
  photoItems,
  shareItems,
  slideshowLabel,
  type PhotoActions,
} from './photoActions'
import PhotoFinderFields from './PhotoFinderFields'
import FilterDialog from '../../../components/FilterDialog'
import { CountBadge, StarIcon } from './Common'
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
  filterButtonRef,
  onResetFilters,
  resetInHeader = false,
  stackPairsEnabled,
  onToggleStackPairs,
  stackTogglePending,
  nextAfterRating = false,
  onNextAfterRatingChange,
  onOpenImport,
  onOpenExport,
  onOpenSettings,
  layout = 'desktop',
  onLogout,
  backLabel = t('Back to projects'),
  backDestination = t('Projects'),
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
  photoSteps,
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
  filterButtonRef: React.RefObject<HTMLButtonElement | null>
  onResetFilters: () => void
  /** Phones on their side have no room to list the filters below the header. */
  resetInHeader?: boolean
  stackPairsEnabled: boolean
  onToggleStackPairs: (next: boolean) => void
  stackTogglePending?: boolean
  nextAfterRating?: boolean
  onNextAfterRatingChange?: (next: boolean) => void
  onOpenImport: () => void
  onOpenExport: () => void
  onOpenSettings: () => void
  layout?: 'desktop' | 'mobile'
  onLogout?: () => void
  backLabel?: string
  backDestination?: string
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
  photoSteps?: React.ReactNode
  /** The bar at the bottom has the actions on photos. */
  actionsInBar?: boolean
}) {
  const { selectedCount } = actions

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(projectName)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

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

  const compact = layout === 'mobile'
  const narrow = !usePageFrom(1180) && !compact
  // Leave room for the name with German labels, a selection and the grid size slider.
  const showSize = usePageFrom(1280)
  const showMoreWords = usePageFrom(1400)
  const roomy = usePageFrom(1600)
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

  const corrections: OverflowMenuItem[] = [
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
  ]
  const phoneItems: OverflowMenuItem[] = [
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
  ]
  const slideshow: OverflowMenuItem = {
    key: 'slideshow',
    shortcut: 'S',
    label: slideshowLabel(actions),
    icon: <PlayIcon className="h-5 w-5" aria-hidden="true" />,
    onSelect: () => onSlideshow?.(),
    disabled: !onSlideshow,
  }
  const settings: OverflowMenuItem[] = [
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
  function moreActions() {
    if (photoOpen && !actionsInBar) {
      const { edits, info, organize, remove } = photoItemGroups(actions)
      const tabs = [
        {
          value: 'photo-actions',
          label: t('Actions'),
          items: [...corrections, ...apart(edits), ...remove],
        },
        { value: 'photo-info', label: t('Photo info'), items: info },
        {
          value: 'photo-share',
          label: t('Share'),
          items: [...shares, ...apart([slideshow])],
        },
        {
          value: 'photo-project',
          label: t('Project'),
          items: [...organize, ...apart(phoneItems), ...settings],
        },
      ]
      return <OverflowMenu tabs={tabs} />
    }
    const items = [
      ...corrections,
      ...phoneItems,
      slideshow,
      ...(compact ? apart(shares) : []),
      ...(compact && !actionsInBar ? apart(photoItems(actions)) : []),
      ...settings,
    ]
    return <OverflowMenu items={items} />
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
    <h1 className={compact ? 'flex min-w-1/5 flex-1' : 'flex min-w-0'}>
      <button
        type="button"
        onClick={startEditing}
        title={t('Rename project')}
        className={`btn btn--plain min-w-0 px-2 text-left ${compact ? 'phone-title phone-title--project flex-1 flex-col items-stretch gap-0' : 'btn--compact block truncate text-sm'}`}
      >
        {compact && photoPosition ? (
          <>
            {/* Phones enlarge the text, and lines with a fixed height would cut it off. */}
            <span className="block truncate leading-tight">{projectName}</span>
            <span
              aria-live="polite"
              className="block truncate text-[0.8em] font-normal leading-tight text-text-muted"
            >
              {photoPosition}
            </span>
          </>
        ) : compact ? (
          <span className="line-clamp-2 w-full wrap-anywhere whitespace-normal">{projectName}</span>
        ) : (
          <span className="block truncate">{projectName}</span>
        )}
      </button>
    </h1>
  )

  const shortcuts = shortcutsOpen ? (
    <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />
  ) : null

  if (compact) {
    return (
      <header className="safe-top z-40 flex-shrink-0 border-b border-border bg-surface">
        <div className="safe-x">
          {/* An import or a saving problem can need another row on a small phone. */}
          <div className="phone-bar flex min-h-14 flex-wrap items-center gap-1.5 px-2">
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
            {photoOpen ? null : galleries}
            <ProgressSlot />
            {photoSteps}
            {resetInHeader && filterCount > 0 && !photoOpen ? (
              <ClearFiltersButton
                onClear={() => clearAndFocus(filterButtonRef, onResetFilters)}
              />
            ) : null}
            <SaveStatus compact />
            {photoOpen ? null : (
              <ImportPhotosButton destination="project" iconOnly onClick={onOpenImport} />
            )}
            <AgentButton compact />
            {moreActions()}
          </div>
        </div>
        {shortcuts}
      </header>
    )
  }

  const pillLabel = narrow ? 'sr-only' : undefined
  const secondaryLabel = showMoreWords ? undefined : 'sr-only'
  const pill = 'btn btn--secondary btn--compact whitespace-nowrap'
  const icon = `${pill} min-w-9 px-2 pointer-coarse:min-w-control`
  const pillClasses = narrow ? icon : `${pill} px-3`
  const secondaryClasses = showMoreWords ? pillClasses : icon

  return (
    <header className="z-40 flex-shrink-0 border-b border-border bg-surface">
      <div className="wide-bar flex min-h-16 w-full flex-wrap items-center justify-end gap-2 px-4 py-2">
        <nav
          className={`flex flex-1 items-center gap-2 text-sm text-text-muted ${showMoreWords ? 'min-w-[18rem]' : 'min-w-[15rem]'}`}
          aria-label={t('Breadcrumb')}
        >
          {showMoreWords ? <StoneTrailLogo className="shrink-0" showLabel={false} /> : null}
          <button
            type="button"
            onClick={onBack}
            data-testid="topbar-back"
            className="btn btn--plain btn--compact px-2"
          >
            {backDestination}
          </button>
          <ChevronRightIcon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
          {title}
        </nav>
        <ProgressSlot />
        <SaveStatus />
        {view === 'grid' && showSize ? (
          <ThumbnailSize
            value={gridSize}
            min={minGridSize}
            max={Math.max(240, minGridSize + 80)}
            initial={Math.max(140, minGridSize)}
            onChange={onGridSizeChange}
          />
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
        <ProjectFilters
          triggerRef={filterButtonRef}
          controls={filters}
          count={filterCount}
          onReset={onResetFilters}
          desktop={{ className: pillClasses, narrow, waiting }}
        />
        {galleries}
        {onQuickFix ? (
          <OverflowMenu
            label={t('Auto corrections')}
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
                  <span className={secondaryLabel}>{t('Auto')}</span>
                </>
              ),
              className: secondaryClasses,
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
                  <span className={secondaryLabel}>{t('Share')}</span>
                </>
              ),
              className: secondaryClasses,
            }}
          />
        ) : null}
        <ImportPhotosButton destination="project" iconOnly={!roomy} onClick={onOpenImport} />
        <AgentButton compact={!roomy} />
        {settingsInHeader ? (
          <button
            type="button"
            onClick={onOpenSettings}
            className={wide ? pillClasses : icon}
            aria-label={t('Settings')}
            title={t('Settings')}
          >
            <SettingsIcon className="h-4 w-4" aria-hidden="true" />
            {wide ? t('Settings') : null}
          </button>
        ) : null}
        {moreActions()}
      </div>
      {shortcuts}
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

type ProjectFilterProps = {
  triggerRef: React.RefObject<HTMLButtonElement | null>
  controls: WorkspaceFilterControls
  count: number
  onReset: () => void
}

export function PhoneFilters(props: ProjectFilterProps) {
  return <ProjectFilters {...props} />
}

/** Only the visible button owns the shortcut, in the desktop header or beside Sort on a phone. */
function ProjectFilters({
  triggerRef: button,
  controls,
  count: filterCount,
  onReset,
  desktop,
}: ProjectFilterProps & {
  desktop?: { className: string; narrow: boolean; waiting: boolean }
}) {
  const [openedFor, setOpenedFor] = useState<'filters' | 'search' | null>(null)
  const open = openedFor !== null
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
  const anchored = open && Boolean(desktop)
  const syncAnchor = useCallback(() => {
    if (button.current) setAnchorRect(button.current.getBoundingClientRect())
  }, [button])
  useLayoutEffect(() => {
    if (!anchored) return
    window.addEventListener('resize', syncAnchor)
    window.addEventListener('scroll', syncAnchor, true)
    return () => {
      window.removeEventListener('resize', syncAnchor)
      window.removeEventListener('scroll', syncAnchor, true)
    }
  }, [anchored, syncAnchor])

  const show = (target: 'filters' | 'search') => {
    if (desktop) syncAnchor()
    setOpenedFor(target)
  }
  const close = () => {
    setOpenedFor(null)
    setAnchorRect(null)
    button.current?.focus()
  }
  const label = filterCount ? t('Filters ({filterCount})', { filterCount }) : t('Filters')
  const search = canDo('search') && !desktop?.waiting ? t('Search photos (/)') : undefined
  useShortcuts({ '/': search ? () => show('search') : undefined })

  return (
    <>
      <button
        type="button"
        ref={button}
        onClick={() => show('filters')}
        className={desktop?.className ?? 'icon-button relative'}
        data-active={filterCount > 0 || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? FILTERS_DIALOG_ID : undefined}
        aria-label={label}
        aria-description={search}
        aria-keyshortcuts={search ? '/' : undefined}
        title={desktop && !desktop.narrow && search ? `${label} · ${search}` : label}
        data-testid={desktop ? 'topbar-filters' : undefined}
      >
        <FilterIcon className={desktop ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
        {desktop ? (
          <span className={desktop.narrow ? 'sr-only' : undefined}>{t('Filters')}</span>
        ) : null}
        {filterCount ? (
          <span className={`badge badge--news${desktop ? '' : ' absolute -right-0.5 -top-0.5'}`}>
            {filterCount}
          </span>
        ) : null}
      </button>
      {open ? (
        <FiltersDialog
          controls={controls}
          focusSearch={openedFor === 'search'}
          onReset={() => {
            onReset()
            close()
          }}
          onClose={close}
          anchorRect={anchorRect}
        />
      ) : null}
    </>
  )
}

export function FiltersDialog({
  controls,
  focusSearch,
  onReset,
  onClose,
  anchorRect,
}: {
  controls: WorkspaceFilterControls
  focusSearch?: boolean
  onReset: () => void
  onClose: () => void
  anchorRect?: DOMRect | null
}) {
  return (
    <FilterDialog
      id={FILTERS_DIALOG_ID}
      onClose={onClose}
      onClear={onReset}
      clearLabel={t('Clear all')}
      anchorRect={anchorRect}
      showLabel={
        controls.resultCount === null
          ? t('Show photos')
          : controls.resultCount
            ? t('Show {value}{value2}', {
                value: countLabel(controls.resultCount),
                value2: controls.resultsSoFar ?? '',
              })
            : t('No photos match{value}', { value: controls.resultsSoFar ?? '' })
      }
    >
      {controls.dateFilterActive ? (
        <div className="mb-3 rounded-xl border border-border bg-surface-subtle px-3 py-2">
          <div className="text-[11px] font-semibold text-text">{t('Date')}</div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-text-muted">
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
        {canDo('search') ? (
          <PhotoFinderFields finder={controls.finder} focusSearch={focusSearch} />
        ) : null}
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-text-muted">
            {t('Rating')}
          </div>
          <MinStarRow value={controls.minStars} onChange={controls.setMinStars} />
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-text-muted">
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
          <Field label={canDo('server') ? t('Phone photos') : t('Kind', undefined, 'photo')}>
            {(field) => (
              <SourceSelect
                {...field}
                value={controls.source}
                onChange={controls.setSource}
                className="field field--compact"
              />
            )}
          </Field>
        ) : null}
      </div>
    </FilterDialog>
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
