import { SparkIcon } from '../../ai/SparkIcon'
import type { AiSuggestion } from '../../../shared/api/ai'
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import {
  ChevronRightIcon,
  InfoIcon,
  CameraIcon,
  FolderIcon,
  ChevronLeftIcon,
  InspectorIcon,
} from './icons'
import { InspectorRailButton, RailDivider } from './Buttons'
import { withChanges } from './ChangeableFacts'
import { colorName } from '../../../shared/colorName'
import KeyDataGrid from './KeyDataGrid'
import SegmentedChoice from '../../../components/SegmentedChoice'
import FilmIcon from '../../../shared/icons/FilmIcon'
import { PanelSection } from './PanelSection'
import { Photo, InspectorField, MetadataSummary, ProjectRef, ColorTag } from '../types'
import { COLOR_MAP } from '../utils'

import { QuickFixPanel } from './QuickFixPanel'
import type { ProfilePhoto } from './ProfileTool'
import type { QuickFixGroupKey, QuickFixState } from '../quickFixState'
import type { QuickFixAction } from '../autoActions'
import type { MirrorAxis } from '../cropUtils'
import type { VersionsOf } from './VersionsTool'
import type { LocalEdits } from '../layers/useLocalEdits'
import { t } from '../../../shared/i18n'

const RIGHT_PANEL_ID = 'workspace-image-details-panel'
const RIGHT_PANEL_CONTENT_ID = `${RIGHT_PANEL_ID}-content`
const RIGHT_KEY_SECTION_ID = `${RIGHT_PANEL_ID}-key-data`
const RIGHT_PROJECT_SECTION_ID = `${RIGHT_PANEL_ID}-projects`
const RIGHT_METADATA_SECTION_ID = `${RIGHT_PANEL_ID}-metadata`

type RightPanelTarget = 'keyData' | 'projects' | 'metadata'

export type InspectorTab = 'details' | 'film' | 'quick-fix'

type QuickFixControlsProps = {
  photo?: ProfilePhoto | null
  /** Instead of all tools, why the open photo cannot be edited. */
  blocked?: string
  note?: React.ReactNode
  onStartCrop: () => void
  onTurn?: (quarters: 1 | 3) => void
  onMirror: (axis: MirrorAxis) => void
  onAuto?: (action: QuickFixAction) => void
  cropping: boolean
  local?: LocalEdits
  quickFixState: QuickFixState | null
  onQuickFixChange: (updater: (prev: QuickFixState) => QuickFixState) => void
  onQuickFixGroupReset: (group: QuickFixGroupKey) => void
  onQuickFixGlobalReset: () => void
  onApplyLook?: (look: QuickFixState) => void
  onUseChart?: () => void
  versions?: VersionsOf
  previewBusy: boolean
  onAdjustingChange?: (adjusting: boolean) => void
  applyToSelection?: boolean
  onApplyToSelectionChange?: (apply: boolean) => void
  canUndo?: boolean
  canRedo?: boolean
  onUndo?: () => void
  onRedo?: () => void
}

/** Long enough to push the data of the photo out of sight. */
const LONG_DESCRIPTION = 160

function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > LONG_DESCRIPTION
  return (
    <div className="mb-3 text-[13px] leading-relaxed">
      <p
        className={`whitespace-pre-line [overflow-wrap:anywhere] ${long && !open ? 'line-clamp-4' : ''}`}
      >
        {text}
      </p>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((shown) => !shown)}
          className="min-h-9 text-[var(--text-muted,#6B645B)] underline decoration-dotted underline-offset-4 hover:decoration-solid pointer-coarse:min-h-11"
        >
          {open ? t('Show less') : t('Show more')}
        </button>
      ) : null}
    </div>
  )
}

/** The arrow keys go from tab to tab, which only one press of Tab reaches together. */
function moveBetweenTabs(event: React.KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
  if (!step) return
  // Otherwise they would open the next photo.
  event.preventDefault()
  event.stopPropagation()
  const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')]
  const at = tabs.indexOf(document.activeElement as HTMLElement)
  const next = tabs[(at + step + tabs.length) % tabs.length]
  next.focus()
  next.click()
}

export function InspectorPanel({
  collapsed,
  onCollapse,
  onExpand,
  hasSelection,
  selectionCount,
  otherProjects,
  onUseAdjustments,
  onChangeDate,
  onChangePlace,
  facts,
  description,
  suggestion,
  about,
  metadataSummary,
  metadataRows,
  warnings,
  metadataLoading,
  metadataError,
  mode = 'sidebar',
  quickFixControls,
  filmPanel,
  activeTab: activeTabProp,
  onActiveTabChange,
  onLiveQuickFixChange,
}: {
  collapsed: boolean
  onCollapse: () => void
  onExpand: () => void
  hasSelection: boolean
  selectionCount: number
  otherProjects: ProjectRef[]
  onUseAdjustments: (project: ProjectRef) => Promise<void> | void
  /** Opens the dialog for the capture date. */
  onChangeDate?: () => void
  /** Opens the dialog for the place. */
  onChangePlace?: () => void
  facts: InspectorField[]
  /** What can be seen on the photo. */
  description?: string | null
  suggestion?: AiSuggestion | null
  /** What is in the photo, and what the suggestion is based on. */
  about?: React.ReactNode
  metadataSummary: MetadataSummary | null
  metadataRows: InspectorField[]
  /** What is wrong with the file. */
  warnings?: React.ReactNode
  metadataLoading: boolean
  metadataError: string | null
  mode?: 'sidebar' | 'mobile'
  quickFixControls?: QuickFixControlsProps | null
  /** The tools of the film studio, while it is open. */
  filmPanel?: React.ReactNode
  activeTab?: InspectorTab
  onActiveTabChange?: (tab: InspectorTab) => void
  onLiveQuickFixChange?: (state: QuickFixState | null) => void
}) {
  const [internalActiveTab, setInternalActiveTab] = useState<InspectorTab>('details')
  const activeTab = activeTabProp ?? internalActiveTab
  const setActiveTab = useCallback(
    (next: InspectorTab) => {
      if (activeTabProp === undefined) {
        setInternalActiveTab(next)
      }
      onActiveTabChange?.(next)
    },
    [activeTabProp, onActiveTabChange]
  )
  const keyDataSectionRef = useRef<HTMLDivElement | null>(null)
  const projectsSectionRef = useRef<HTMLDivElement | null>(null)
  const metadataSectionRef = useRef<HTMLDivElement | null>(null)
  const [keyDataOpen, setKeyDataOpen] = useState(true)
  const [projectsOpen, setProjectsOpen] = useState(true)
  const [metadataOpen, setMetadataOpen] = useState(false)
  const [liveQuickFixState, setLiveQuickFixState] = useState<QuickFixState | null>(null)
  const liveQuickFixDraftRef = useRef<QuickFixState | null>(null)
  const lastPreviewBusyRef = useRef(quickFixControls?.previewBusy ?? false)
  const pendingTargetRef = useRef<RightPanelTarget | null>(null)
  const isMobilePanel = mode === 'mobile'
  const collapsedState = isMobilePanel ? false : collapsed
  const panelShellClass = isMobilePanel
    ? 'flex h-full min-h-0 flex-col'
    : 'flex h-full min-h-0 flex-col overflow-hidden bg-[var(--surface,#FFFFFF)]'

  const quickFixPreviewBusy = quickFixControls?.previewBusy ?? false

  const keyDataRows = useMemo(
    () => [
      ...withChanges(facts, { [t('Capture date')]: onChangeDate, [t('Place')]: onChangePlace }),
      // Only what somebody decided. The controls are below the photo.
      ...(metadataSummary?.rating
        ? [{ label: t('Rating'), value: `${metadataSummary.rating} / 5` }]
        : []),
      ...(suggestion
        ? [
            {
              label: t('AI suggests'),
              value: (
                <span className="inline-flex items-center gap-1 text-[var(--ai,#2C5B58)]">
                  <SparkIcon className="h-3.5 w-3.5" />
                  {suggestion.rating} / 5{suggestion.pick ? t(', pick') : ''}
                </span>
              ),
            },
          ]
        : []),
      ...(metadataSummary && metadataSummary.colorLabel !== 'None'
        ? [
            {
              label: t('Color Label'),
              value: <ColorLabelValue value={metadataSummary.colorLabel} />,
            },
          ]
        : []),
      ...(metadataSummary?.pickRejectLabel
        ? [{ label: t('Choice'), value: metadataSummary.pickRejectLabel }]
        : []),
    ],
    [facts, metadataSummary, onChangeDate, onChangePlace, suggestion]
  )

  const ensureSectionOpen = useCallback((target: RightPanelTarget) => {
    if (target === 'keyData') setKeyDataOpen(true)
    else if (target === 'projects') setProjectsOpen(true)
    else setMetadataOpen(true)
  }, [])

  useEffect(() => {
    if (!hasSelection) {
      liveQuickFixDraftRef.current = null
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset optimistic preview immediately when there is no selection.
      setLiveQuickFixState(null)
    }
  }, [hasSelection])

  const handleLiveQuickFixState = useCallback(
    (state: QuickFixState | null) => {
      onLiveQuickFixChange?.(state) // Notify parent
      if (state) {
        liveQuickFixDraftRef.current = state
        setLiveQuickFixState(state)
        return
      }
      if (quickFixPreviewBusy) {
        setLiveQuickFixState(liveQuickFixDraftRef.current)
        onLiveQuickFixChange?.(liveQuickFixDraftRef.current)
      } else {
        liveQuickFixDraftRef.current = null
        setLiveQuickFixState(null)
        onLiveQuickFixChange?.(null)
      }
    },
    [quickFixPreviewBusy, onLiveQuickFixChange]
  )

  useEffect(() => {
    if (lastPreviewBusyRef.current && !quickFixPreviewBusy) {
      liveQuickFixDraftRef.current = null
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Clear optimistic layer once server preview catches up.
      setLiveQuickFixState(null)
    }
    lastPreviewBusyRef.current = quickFixPreviewBusy
  }, [quickFixPreviewBusy])

  const scrollToTarget = useCallback((target: RightPanelTarget) => {
    const refMap: Record<RightPanelTarget, React.RefObject<HTMLDivElement | null>> = {
      keyData: keyDataSectionRef,
      projects: projectsSectionRef,
      metadata: metadataSectionRef,
    }
    const ref = refMap[target]?.current
    if (ref) {
      ref.scrollIntoView({ block: 'start', behavior: 'smooth' })
      if (typeof ref.focus === 'function') {
        ref.focus({ preventScroll: true })
      }
    }
  }, [])

  useEffect(() => {
    if (collapsed) return
    const target = pendingTargetRef.current
    if (!target) return
    ensureSectionOpen(target)
    scrollToTarget(target)
    pendingTargetRef.current = null
  }, [collapsed, ensureSectionOpen, scrollToTarget])

  const handleRailSelect = useCallback(
    (target: RightPanelTarget) => {
      setActiveTab('details')
      ensureSectionOpen(target)
      if (collapsed) {
        pendingTargetRef.current = target
        onExpand()
        return
      }
      scrollToTarget(target)
    },
    [collapsed, ensureSectionOpen, onExpand, scrollToTarget, setActiveTab]
  )

  return (
    <aside
      id={RIGHT_PANEL_ID}
      role="complementary"
      aria-label={t('Photo panel')}
      className={`relative h-full min-h-0 ${isMobilePanel ? `touch-panel ${activeTab === 'quick-fix' ? 'px-3 pt-3' : ''}` : ''}`}
      data-state={collapsedState ? 'collapsed' : 'expanded'}
    >
      <div
        data-panel="body"
        aria-hidden={collapsedState}
        className={`h-full min-h-0 ${isMobilePanel ? '' : `transition-opacity duration-150 ${collapsedState ? 'pointer-events-none opacity-0' : 'opacity-100'}`} `}
      >
        <div className={panelShellClass}>
          {!isMobilePanel ? (
            <header className="flex-none border-b border-[var(--border,#EDE1C6)] px-3 py-2">
              <div className="flex items-center gap-3 mb-2">
                <button
                  type="button"
                  aria-label={t('Collapse photo panel')}
                  aria-controls={RIGHT_PANEL_CONTENT_ID}
                  onClick={onCollapse}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border,#EDE1C6)] text-[var(--text,#1F1E1B)] transition hover:border-[var(--text,#1F1E1B)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
                </button>
                <InspectorIcon className="h-4 w-4 text-[var(--text,#1F1E1B)]" aria-hidden="true" />
                <span className="text-sm font-semibold text-[var(--text,#1F1E1B)]">
                  {t('Photo')}
                </span>
              </div>
              <div
                role="tablist"
                aria-label={t('Photo panel')}
                onKeyDown={moveBetweenTabs}
                className="grid auto-cols-fr grid-flow-col rounded-lg bg-[var(--surface-muted,#F3EBDD)] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'details'}
                  aria-controls={RIGHT_PANEL_CONTENT_ID}
                  id="tab-details"
                  tabIndex={activeTab === 'details' ? 0 : -1}
                  onClick={() => setActiveTab('details')}
                  className={`rounded-md py-1.5 text-xs font-semibold transition-all ${
                    activeTab === 'details'
                      ? 'bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] shadow-sm'
                      : 'text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]'
                  }`}
                >
                  {t('Info')}
                </button>
                {filmPanel ? (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'film'}
                    aria-controls={RIGHT_PANEL_CONTENT_ID}
                    id="tab-film"
                    tabIndex={activeTab === 'film' ? 0 : -1}
                    onClick={() => setActiveTab('film')}
                    className={`rounded-md py-1.5 text-xs font-semibold transition-all ${
                      activeTab === 'film'
                        ? 'bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] shadow-sm'
                        : 'text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]'
                    }`}
                  >
                    {t('Film')}
                  </button>
                ) : null}
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'quick-fix'}
                  aria-controls={RIGHT_PANEL_CONTENT_ID}
                  id="tab-quick-fix"
                  tabIndex={activeTab === 'quick-fix' ? 0 : -1}
                  onClick={() => setActiveTab('quick-fix')}
                  className={`rounded-md py-1.5 text-xs font-semibold transition-all ${
                    activeTab === 'quick-fix'
                      ? 'bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] shadow-sm'
                      : 'text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]'
                  }`}
                >
                  {t('Edit')}
                </button>
              </div>
            </header>
          ) : null}
          <div id={RIGHT_PANEL_CONTENT_ID} className="flex min-h-0 flex-1 flex-col">
            {isMobilePanel && filmPanel && activeTab !== 'details' ? (
              <div className={`shrink-0 pb-2 ${activeTab === 'film' ? 'px-3 pt-3' : ''}`}>
                <SegmentedChoice
                  label={t('Tools')}
                  name="film-studio-tools"
                  options={[
                    { value: 'film', label: t('Film') },
                    { value: 'quick-fix', label: t('Fine-tune') },
                  ]}
                  value={activeTab}
                  onChange={setActiveTab}
                />
              </div>
            ) : null}
            {activeTab === 'details' ? (
              <div className="flex flex-1 min-h-0 flex-col overflow-y-auto overflow-x-hidden">
                <PanelSection
                  id={RIGHT_KEY_SECTION_ID}
                  ref={keyDataSectionRef}
                  icon={<InfoIcon className="h-4 w-4" aria-hidden="true" />}
                  label={t('Key data')}
                  open={keyDataOpen}
                  onToggle={() => setKeyDataOpen((open) => !open)}
                >
                  <div className="mb-3 space-y-2 empty:hidden">
                    {metadataLoading ? (
                      <p className="text-xs text-[var(--text-muted,#6B645B)]">
                        {t('Loading details…')}
                      </p>
                    ) : null}
                    {metadataError ? (
                      <p className="text-xs text-[var(--danger,#C73A37)]">{metadataError}</p>
                    ) : null}
                    {warnings}
                  </div>
                  {hasSelection && description ? (
                    <Description key={description} text={description} />
                  ) : null}
                  {hasSelection ? (
                    <>
                      <KeyDataGrid rows={keyDataRows} />
                      {about ? <div className="mt-3">{about}</div> : null}
                    </>
                  ) : (
                    <p className="text-sm text-[var(--text-muted,#6B645B)]">
                      {t('Select a photo from the gallery to inspect its details.')}
                    </p>
                  )}
                </PanelSection>
                {otherProjects.length ? (
                  <PanelSection
                    id={RIGHT_PROJECT_SECTION_ID}
                    ref={projectsSectionRef}
                    icon={<FolderIcon className="h-4 w-4" aria-hidden="true" />}
                    label={t('Also in')}
                    open={projectsOpen}
                    onToggle={() => setProjectsOpen((open) => !open)}
                  >
                    <OtherProjects projects={otherProjects} onUseAdjustments={onUseAdjustments} />
                  </PanelSection>
                ) : null}
                <PanelSection
                  id={RIGHT_METADATA_SECTION_ID}
                  ref={metadataSectionRef}
                  icon={<CameraIcon className="h-4 w-4" aria-hidden="true" />}
                  label={t('All metadata')}
                  open={metadataOpen}
                  onToggle={() => setMetadataOpen((open) => !open)}
                >
                  {hasSelection ? (
                    metadataRows.length ? (
                      <KeyDataGrid rows={metadataRows} />
                    ) : (
                      <p className="text-sm text-[var(--text-muted,#6B645B)]">
                        {t('The file has no other metadata.')}
                      </p>
                    )
                  ) : (
                    <p className="text-sm text-[var(--text-muted,#6B645B)]">
                      {t('Select a photo to review metadata.')}
                    </p>
                  )}
                </PanelSection>
              </div>
            ) : quickFixControls?.photo?.type === 'VIDEO' ? (
              <p className="p-3 text-body text-text-muted">
                {quickFixControls.photo.onPhone
                  ? t('Videos of the phone can be rated, and the gallery plays them.')
                  : t('Videos can be watched, rated and exported, but not edited.')}
              </p>
            ) : quickFixControls?.blocked ? (
              <p className="p-3 text-body text-text-muted">{quickFixControls.blocked}</p>
            ) : activeTab === 'film' ? (
              filmPanel
            ) : (
              <QuickFixPanel
                compact={isMobilePanel}
                hasSelection={hasSelection}
                selectionCount={selectionCount}
                photo={quickFixControls?.photo}
                note={quickFixControls?.note}
                onStartCrop={quickFixControls?.onStartCrop ?? (() => {})}
                onTurn={quickFixControls?.onTurn}
                onMirror={quickFixControls?.onMirror}
                onAuto={quickFixControls?.onAuto}
                cropping={quickFixControls?.cropping ?? false}
                local={quickFixControls?.local}
                quickFixState={quickFixControls?.quickFixState ?? null}
                onQuickFixChange={quickFixControls?.onQuickFixChange ?? (() => {})}
                onQuickFixGroupReset={quickFixControls?.onQuickFixGroupReset ?? (() => {})}
                onQuickFixGlobalReset={quickFixControls?.onQuickFixGlobalReset ?? (() => {})}
                onApplyLook={quickFixControls?.onApplyLook}
                onUseChart={quickFixControls?.onUseChart}
                versions={quickFixControls?.versions}
                previewBusy={quickFixControls?.previewBusy ?? false}
                onLiveStateChange={handleLiveQuickFixState}
                onAdjustingChange={quickFixControls?.onAdjustingChange}
                applyToSelection={quickFixControls?.applyToSelection}
                onApplyToSelectionChange={quickFixControls?.onApplyToSelectionChange}
                canUndo={quickFixControls?.canUndo}
                canRedo={quickFixControls?.canRedo}
                onUndo={quickFixControls?.onUndo}
                onRedo={quickFixControls?.onRedo}
              />
            )}
          </div>
        </div>
      </div>
      {!isMobilePanel ? (
        <div
          data-panel="rail"
          aria-hidden={!collapsed}
          className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-150 ${collapsed ? 'opacity-100' : 'opacity-0'}`}
        >
          {collapsed ? (
            <InspectorRail
              onExpand={onExpand}
              onFilm={
                filmPanel
                  ? () => {
                      setActiveTab('film')
                      onExpand()
                    }
                  : undefined
              }
              onKeyData={() => handleRailSelect('keyData')}
              onProjects={otherProjects.length ? () => handleRailSelect('projects') : undefined}
              onMetadata={() => handleRailSelect('metadata')}
            />
          ) : null}
        </div>
      ) : null}
    </aside>
  )
}

function ColorLabelValue({ value }: { value: ColorTag }) {
  const swatch = COLOR_MAP[value] ?? COLOR_MAP.None
  return (
    <span className="inline-flex w-full items-center justify-end gap-2 text-right">
      <span
        className="h-3 w-3 rounded-full border border-[var(--border,#EDE1C6)]"
        style={{ backgroundColor: swatch }}
      />
      {colorName(value)}
    </span>
  )
}

function InspectorRail({
  onExpand,
  onFilm,
  onKeyData,
  onProjects,
  onMetadata,
}: {
  onExpand: () => void
  onFilm?: () => void
  onKeyData: () => void
  onProjects?: () => void
  onMetadata: () => void
}) {
  return (
    <div
      role="toolbar"
      aria-label={t('Photo panel rail')}
      className="pointer-events-auto flex h-full w-full flex-col items-center bg-[var(--surface,#FFFFFF)] px-1 py-3"
    >
      <div className="flex flex-col items-center gap-2">
        <InspectorRailButton
          icon={<ChevronLeftIcon className="h-4 w-4" />}
          label={t('Expand photo panel')}
          onClick={onExpand}
        />
        <RailDivider />
      </div>
      <div className="mt-3 flex flex-1 flex-col items-center gap-2">
        {onFilm ? (
          <InspectorRailButton
            icon={<FilmIcon className="h-4 w-4" />}
            label={t('Film')}
            onClick={onFilm}
          />
        ) : null}
        <InspectorRailButton
          icon={<InfoIcon className="h-4 w-4" />}
          label={t('Key data')}
          onClick={onKeyData}
        />
        {onProjects ? (
          <InspectorRailButton
            icon={<FolderIcon className="h-4 w-4" />}
            label={t('Also in')}
            onClick={onProjects}
          />
        ) : null}
        <InspectorRailButton
          icon={<CameraIcon className="h-4 w-4" />}
          label={t('Metadata')}
          onClick={onMetadata}
        />
      </div>
    </div>
  )
}

function OtherProjects({
  projects,
  onUseAdjustments,
}: {
  projects: ProjectRef[]
  onUseAdjustments: (project: ProjectRef) => Promise<void> | void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <ul className="space-y-2">
      {projects.map((project) => (
        <li key={project.id} className="flex items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text,#1F1E1B)]">
            {project.name}
          </span>
          <button
            type="button"
            disabled={busy}
            aria-label={t('Use adjustments of {name}', { name: project.name })}
            onClick={async () => {
              setBusy(true)
              await onUseAdjustments(project)
              setBusy(false)
            }}
            className="inline-flex min-h-9 flex-none items-center rounded-full border border-[var(--border,#EDE1C6)] px-4 text-[12px] font-semibold text-[var(--text,#1F1E1B)] transition hover:border-[var(--text,#1F1E1B)] disabled:opacity-60"
          >
            {t('Use adjustments')}
          </button>
        </li>
      ))}
    </ul>
  )
}
