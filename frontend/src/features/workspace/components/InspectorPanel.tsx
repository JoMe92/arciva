import React, { useState, useRef, useEffect, useCallback, useMemo, useId } from 'react'
import { RawPlaceholder, RawPlaceholderFrame } from '../../../components/RawPlaceholder'
import {
  ChevronRightIcon,
  InfoIcon,
  CheckIcon,
  CameraIcon,
  MinusIcon,
  PlusIcon,
  FrameIcon,
  PreviewIcon,
  FolderIcon,
  ChevronLeftIcon,
  InspectorIcon,
} from './icons'
import { InspectorRailButton, RailDivider } from './Buttons'
import { StarRow, ColorSwatch, Badge } from './Common'
import {
  Photo,
  InspectorField,
  MetadataSummary,
  InspectorPreviewData,
  ProjectRef,
  ColorTag,
  InspectorViewportRect,
} from '../types'
import { COLOR_MAP } from '../utils'

import { QuickFixPanel } from './QuickFixPanel'
import type { QuickFixGroupKey, QuickFixState } from '../quickFixState'

const RIGHT_PANEL_ID = 'workspace-image-details-panel'
const RIGHT_PANEL_CONTENT_ID = `${RIGHT_PANEL_ID}-content`
const RIGHT_KEY_SECTION_ID = `${RIGHT_PANEL_ID}-key-data`
const RIGHT_PROJECT_SECTION_ID = `${RIGHT_PANEL_ID}-projects`
const RIGHT_METADATA_SECTION_ID = `${RIGHT_PANEL_ID}-metadata`

type RightPanelTarget = 'keyData' | 'projects' | 'metadata'

export type InspectorTab = 'details' | 'quick-fix'

type QuickFixControlsProps = {
  onStartCrop: () => void
  onTurn: (quarters: 1 | 3) => void
  cropping: boolean
  quickFixState: QuickFixState | null
  onQuickFixChange: (updater: (prev: QuickFixState) => QuickFixState) => void
  onQuickFixGroupReset: (group: QuickFixGroupKey) => void
  onQuickFixGlobalReset: () => void
  onApplyLook?: (look: QuickFixState) => void
  previewBusy: boolean
  saving: boolean
  errorMessage: string | null
  onAdjustingChange?: (adjusting: boolean) => void
  applyToSelection?: boolean
  onApplyToSelectionChange?: (apply: boolean) => void
  canUndo?: boolean
  canRedo?: boolean
  onUndo?: () => void
  onRedo?: () => void
}

export function InspectorPanel({
  collapsed,
  onCollapse,
  onExpand,
  hasSelection,
  selectionCount,
  otherProjects,
  onUseAdjustments,
  facts,
  metadataSummary,
  metadataRows,
  metadataWarnings,
  metadataLoading,
  metadataError,
  previewAsset,
  detailZoom,
  detailMinZoom,
  detailMaxZoom,
  onDetailZoomIn,
  onDetailZoomOut,
  onDetailZoomReset,
  detailViewport,
  onPreviewPan,
  mode = 'sidebar',
  quickFixControls,
  activeTab: activeTabProp,
  onActiveTabChange,
  onLiveQuickFixChange,
  hidePreview = false,
}: {
  collapsed: boolean
  onCollapse: () => void
  onExpand: () => void
  hasSelection: boolean
  selectionCount: number
  otherProjects: ProjectRef[]
  onUseAdjustments: (project: ProjectRef) => Promise<void> | void
  facts: InspectorField[]
  metadataSummary: MetadataSummary | null
  metadataRows: InspectorField[]
  metadataWarnings: string[]
  metadataLoading: boolean
  metadataError: string | null
  previewAsset: InspectorPreviewData | null
  detailZoom: number
  detailMinZoom: number
  detailMaxZoom: number
  onDetailZoomIn: () => void
  onDetailZoomOut: () => void
  onDetailZoomReset: () => void
  detailViewport: InspectorViewportRect | null
  onPreviewPan?: (position: { x: number; y: number }) => void
  mode?: 'sidebar' | 'mobile'
  quickFixControls?: QuickFixControlsProps | null
  activeTab?: InspectorTab
  onActiveTabChange?: (tab: InspectorTab) => void
  onLiveQuickFixChange?: (state: QuickFixState | null) => void
  /** For layouts that already show the photo next to the panel. */
  hidePreview?: boolean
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
  const [previewOpen, setPreviewOpen] = useState(true)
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
    : 'flex h-full min-h-0 flex-col overflow-hidden rounded-[var(--r-lg,20px)] border border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] p-4 shadow-[0_30px_80px_rgba(31,30,27,0.16)]'
  const panelContentClass = isMobilePanel
    ? 'flex flex-1 min-h-0 flex-col gap-3'
    : 'flex flex-1 min-h-0 flex-col gap-3 pr-4'

  const quickFixPreviewBusy = quickFixControls?.previewBusy ?? false

  const keyDataRows = useMemo(
    () => [
      ...facts,
      { label: 'Rating', value: formatRatingValue(metadataSummary?.rating) },
      {
        label: 'Color Label',
        value: <ColorLabelValue value={(metadataSummary?.colorLabel ?? 'None') as ColorTag} />,
      },
      { label: 'Pick/Reject', value: metadataSummary?.pickRejectLabel ?? '—' },
    ],
    [facts, metadataSummary]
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
      ensureSectionOpen(target)
      if (collapsed) {
        pendingTargetRef.current = target
        onExpand()
        return
      }
      scrollToTarget(target)
    },
    [collapsed, ensureSectionOpen, onExpand, scrollToTarget]
  )

  return (
    <aside
      id={RIGHT_PANEL_ID}
      role="complementary"
      aria-label="Image Details panel"
      className={`relative h-full min-h-0 ${isMobilePanel ? 'touch-panel px-3 pt-3' : 'px-2 py-4'} `}
      data-state={collapsedState ? 'collapsed' : 'expanded'}
    >
      <div
        data-panel="body"
        aria-hidden={collapsedState}
        className={`h-full min-h-0 ${isMobilePanel ? '' : `transition-opacity duration-150 ${collapsedState ? 'pointer-events-none opacity-0' : 'opacity-100'}`} `}
      >
        <div className={panelShellClass}>
          {!isMobilePanel ? (
            <header className="sticky top-0 z-10 border-b border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] pb-3">
              <div className="flex items-center gap-3 mb-3">
                <button
                  type="button"
                  aria-label="Collapse Image Details panel"
                  aria-controls={RIGHT_PANEL_CONTENT_ID}
                  onClick={onCollapse}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border,#EDE1C6)] text-[var(--text,#1F1E1B)] transition hover:border-[var(--text,#1F1E1B)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring,#1A73E8)]"
                >
                  <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
                </button>
                <InspectorIcon className="h-4 w-4 text-[var(--text,#1F1E1B)]" aria-hidden="true" />
                <span className="text-sm font-semibold text-[var(--text,#1F1E1B)]">
                  Image Details
                </span>
              </div>
              <div role="tablist" className="grid grid-cols-2 rounded-lg bg-[var(--surface-muted,#F3EBDD)] p-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'details'}
                  aria-controls={RIGHT_PANEL_CONTENT_ID}
                  id="tab-details"
                  tabIndex={activeTab === 'details' ? 0 : -1}
                  onClick={() => setActiveTab('details')}
                  className={`rounded-md py-1.5 text-xs font-semibold transition-all ${activeTab === 'details'
                    ? 'bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] shadow-sm'
                    : 'text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]'
                    }`}
                >
                  Details
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'quick-fix'}
                  aria-controls={RIGHT_PANEL_CONTENT_ID}
                  id="tab-quick-fix"
                  tabIndex={activeTab === 'quick-fix' ? 0 : -1}
                  onClick={() => setActiveTab('quick-fix')}
                  className={`rounded-md py-1.5 text-xs font-semibold transition-all ${activeTab === 'quick-fix'
                    ? 'bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] shadow-sm'
                    : 'text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]'
                    }`}
                >
                  Quick Fix
                </button>
              </div>
            </header>
          ) : null}
          <div id={RIGHT_PANEL_CONTENT_ID} className={panelContentClass}>
            {hidePreview ? null : (
              <InspectorPreviewCard
                preview={previewAsset}
                hasSelection={hasSelection}
                zoomLevel={detailZoom}
                minZoom={detailMinZoom}
                maxZoom={detailMaxZoom}
                viewport={detailViewport}
                onZoomIn={onDetailZoomIn}
                onZoomOut={onDetailZoomOut}
                onZoomReset={onDetailZoomReset}
                onPanPreview={onPreviewPan}
                open={previewOpen}
                onToggle={() => setPreviewOpen((open) => !open)}
                optimisticQuickFix={null} // Keep navigator static (no preview effects)
                committedQuickFix={null}
              />
            )}
            {activeTab === 'details' ? (
              <div className="flex flex-1 min-h-0 flex-col gap-3 overflow-y-auto overflow-x-hidden pr-1">
                <InspectorSection
                  id={RIGHT_KEY_SECTION_ID}
                  ref={keyDataSectionRef}
                  icon={<InfoIcon className="h-4 w-4" aria-hidden="true" />}
                  label="Key Data"
                  open={keyDataOpen}
                  onToggle={() => setKeyDataOpen((open) => !open)}
                >
                  <div className="mb-3 space-y-2 empty:hidden">
                  {metadataLoading ? (
                    <p className="text-xs text-[var(--text-muted,#6B645B)]">Loading details…</p>
                  ) : null}
                  {metadataError ? <p className="text-xs text-[#B42318]">{metadataError}</p> : null}
                  {metadataWarnings.length ? (
                    <ul className="space-y-1 rounded-[12px] border border-[#F59E0B]/40 bg-[#FFF7ED] px-3 py-2 text-[11px] text-[#B45309]">
                      {metadataWarnings.map((warning) => (
                        <li key={warning} className="flex items-start gap-2">
                          <span className="mt-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full border border-[#F59E0B] text-[10px]">
                            !
                          </span>
                          <span className="flex-1 break-words">{warning}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  </div>
                  {hasSelection ? (
                    <KeyDataGrid rows={keyDataRows} />
                  ) : (
                    <p className="text-sm text-[var(--text-muted,#6B645B)]">
                      Select a photo from the gallery to inspect its details.
                    </p>
                  )}
                </InspectorSection>
                {otherProjects.length ? (
                  <InspectorSection
                    id={RIGHT_PROJECT_SECTION_ID}
                    ref={projectsSectionRef}
                    icon={<FolderIcon className="h-4 w-4" aria-hidden="true" />}
                    label="Also in"
                    open={projectsOpen}
                    onToggle={() => setProjectsOpen((open) => !open)}
                  >
                    <OtherProjects projects={otherProjects} onUseAdjustments={onUseAdjustments} />
                  </InspectorSection>
                ) : null}
                <InspectorSection
                  id={RIGHT_METADATA_SECTION_ID}
                  ref={metadataSectionRef}
                  icon={<CameraIcon className="h-4 w-4" aria-hidden="true" />}
                  label="All metadata"
                  open={metadataOpen}
                  onToggle={() => setMetadataOpen((open) => !open)}
                >
                  {hasSelection ? (
                    metadataRows.length ? (
                      <KeyDataGrid rows={metadataRows} />
                    ) : (
                      <p className="text-sm text-[var(--text-muted,#6B645B)]">
                        The file has no other metadata.
                      </p>
                    )
                  ) : (
                    <p className="text-sm text-[var(--text-muted,#6B645B)]">
                      Select a photo to review metadata.
                    </p>
                  )}
                </InspectorSection>
              </div>
            ) : (
              <QuickFixPanel
                compact={isMobilePanel}
                hasSelection={hasSelection}
                selectionCount={selectionCount}
                onStartCrop={quickFixControls?.onStartCrop ?? (() => { })}
                onTurn={quickFixControls?.onTurn}
                cropping={quickFixControls?.cropping ?? false}
                quickFixState={quickFixControls?.quickFixState ?? null}
                onQuickFixChange={quickFixControls?.onQuickFixChange ?? (() => { })}
                onQuickFixGroupReset={quickFixControls?.onQuickFixGroupReset ?? (() => { })}
                onQuickFixGlobalReset={quickFixControls?.onQuickFixGlobalReset ?? (() => { })}
                onApplyLook={quickFixControls?.onApplyLook}
                previewBusy={quickFixControls?.previewBusy ?? false}
                saving={quickFixControls?.saving ?? false}
                errorMessage={quickFixControls?.errorMessage ?? null}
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
          className={`pointer-events-none absolute inset-0 flex items-center justify-center px-1 py-2 transition-opacity duration-150 ${collapsed ? 'opacity-100' : 'opacity-0'}`}
        >
          {collapsed ? (
            <InspectorRail
              onExpand={onExpand}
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

type InspectorPreviewCardProps = {
  preview: InspectorPreviewData | null
  hasSelection: boolean
  zoomLevel: number
  minZoom: number
  maxZoom: number
  viewport: InspectorViewportRect | null
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomReset: () => void
  onPanPreview?: (position: { x: number; y: number }) => void
  open: boolean
  onToggle: () => void
  optimisticQuickFix?: QuickFixState | null
  committedQuickFix?: QuickFixState | null
}

type PreviewEffectStyle = {
  filter?: string
  overlayColor?: string
  overlayOpacity?: number
  transform?: string
}

const clampPreviewValue = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

function buildQuickFixPreviewEffect(
  committed: QuickFixState | null | undefined,
  optimistic: QuickFixState | null | undefined
): PreviewEffectStyle | null {
  if (!committed || !optimistic) return null
  const exposureDelta = optimistic.exposure.exposure - committed.exposure.exposure
  const contrastDelta = optimistic.exposure.contrast - committed.exposure.contrast
  const highlightsDelta = optimistic.exposure.highlights - committed.exposure.highlights
  const shadowsDelta = optimistic.exposure.shadows - committed.exposure.shadows
  const temperatureDelta = optimistic.color.temperature - committed.color.temperature
  const tintDelta = optimistic.color.tint - committed.color.tint
  const verticalDelta = optimistic.geometry.vertical - committed.geometry.vertical
  const horizontalDelta = optimistic.geometry.horizontal - committed.geometry.horizontal
  const filters: string[] = []
  let hasEffect = false

  const brightness = clampPreviewValue(1 + exposureDelta * 0.35 + highlightsDelta * 0.2 - shadowsDelta * 0.2, 0.2, 3)
  if (Math.abs(brightness - 1) > 0.01) {
    filters.push(`brightness(${brightness.toFixed(3)})`)
    hasEffect = true
  }

  if (Math.abs(contrastDelta) > 0.01) {
    const contrast = clampPreviewValue(1 + contrastDelta * 0.6, 0.2, 3)
    filters.push(`contrast(${contrast.toFixed(3)})`)
    hasEffect = true
  }

  if (Math.abs(tintDelta) > 0.01) {
    filters.push(`hue-rotate(${(tintDelta * 30).toFixed(2)}deg)`)
    hasEffect = true
  }

  if (Math.abs(temperatureDelta) > 0.01) {
    const saturation = clampPreviewValue(1 + temperatureDelta * 0.35, 0.2, 2.5)
    filters.push(`saturate(${saturation.toFixed(3)})`)
    hasEffect = true
  }

  const colorIntensity = Math.max(Math.abs(temperatureDelta), Math.abs(tintDelta))
  let overlayColor: string | undefined
  let overlayOpacity: number | undefined
  if (colorIntensity > 0.01) {
    const warm = clampPreviewValue(temperatureDelta, -1, 1)
    const tint = clampPreviewValue(tintDelta, -1, 1)
    const red = clampPreviewValue(Math.round(200 + warm * 40 + tint * 30), 120, 255)
    const green = clampPreviewValue(Math.round(200 - tint * 35 - warm * 30), 120, 255)
    const blue = clampPreviewValue(Math.round(200 - warm * 40 + tint * 30), 120, 255)
    overlayColor = `rgb(${red}, ${green}, ${blue})`
    overlayOpacity = clampPreviewValue(colorIntensity * 0.45, 0, 0.35)
    hasEffect = true
  }

  let transform: string | undefined
  if (Math.abs(verticalDelta) > 0.01 || Math.abs(horizontalDelta) > 0.01) {
    const tiltX = clampPreviewValue(verticalDelta * -5, -8, 8)
    const tiltY = clampPreviewValue(horizontalDelta * 5, -8, 8)
    transform = `perspective(1200px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`
    hasEffect = true
  }

  if (!hasEffect) return null
  return {
    filter: filters.join(' '),
    overlayColor,
    overlayOpacity,
    transform,
  }
}

export function InspectorPreviewCard({
  preview,
  hasSelection,
  zoomLevel,
  minZoom,
  maxZoom,
  viewport,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onPanPreview,
  open,
  onToggle,
  optimisticQuickFix,
  committedQuickFix,
}: InspectorPreviewCardProps) {
  const contentId = useId()
  const imageSrc = preview?.src ?? preview?.thumbSrc ?? null
  const zoomPercent = `${Math.round(zoomLevel * 100)}%`
  const controlsDisabled = !hasSelection
  const canZoomIn = zoomLevel < maxZoom - 0.01
  const canZoomOut = zoomLevel > minZoom + 0.01

  const previewMessage = hasSelection
    ? 'Preview unavailable for this asset.'
    : 'Select a photo to see it here.'

  const optimisticEffect = useMemo(
    () => buildQuickFixPreviewEffect(committedQuickFix, optimisticQuickFix),
    [committedQuickFix, optimisticQuickFix]
  )
  const previewEffectStyle =
    optimisticEffect && (optimisticEffect.filter || optimisticEffect.transform)
      ? {
        filter: optimisticEffect.filter,
        transform: optimisticEffect.transform,
        transition: 'filter 120ms ease, transform 160ms ease',
      }
      : undefined

  const handleWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      if (!hasSelection) return
      event.preventDefault()
      if (event.deltaY < 0) onZoomIn()
      else onZoomOut()
    },
    [hasSelection, onZoomIn, onZoomOut]
  )

  const indicatorStyle = useMemo(() => {
    if (!viewport) return null
    return {
      left: `${viewport.x * 100}%`,
      top: `${viewport.y * 100}%`,
      width: `${viewport.width * 100}%`,
      height: `${viewport.height * 100}%`,
    }
  }, [viewport])

  const previewDragRef = useRef<number | null>(null)

  const emitPanFromRelative = useCallback(
    (relativeX: number, relativeY: number) => {
      if (!viewport || !onPanPreview || !hasSelection) return
      const clampCoordinate = (center: number, size: number) => {
        if (!Number.isFinite(size) || size <= 0) return 0
        const half = size / 2
        const max = Math.max(0, 1 - size)
        const target = center - half
        return Math.min(max, Math.max(0, target))
      }
      onPanPreview({
        x: clampCoordinate(relativeX, viewport.width),
        y: clampCoordinate(relativeY, viewport.height),
      })
    },
    [hasSelection, onPanPreview, viewport]
  )

  const handlePreviewPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!preview || !viewport || !onPanPreview || !hasSelection) return
      event.preventDefault()
      previewDragRef.current = event.pointerId
      event.currentTarget.setPointerCapture(event.pointerId)
      const bounds = event.currentTarget.getBoundingClientRect()
      emitPanFromRelative(
        (event.clientX - bounds.left) / bounds.width,
        (event.clientY - bounds.top) / bounds.height
      )
    },
    [emitPanFromRelative, hasSelection, onPanPreview, preview, viewport]
  )

  const handlePreviewPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (previewDragRef.current !== event.pointerId) return
      if (!preview || !viewport || !onPanPreview || !hasSelection) return
      event.preventDefault()
      const bounds = event.currentTarget.getBoundingClientRect()
      emitPanFromRelative(
        (event.clientX - bounds.left) / bounds.width,
        (event.clientY - bounds.top) / bounds.height
      )
    },
    [emitPanFromRelative, hasSelection, onPanPreview, preview, viewport]
  )

  const releasePreviewPointer = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (previewDragRef.current !== event.pointerId) return
    previewDragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }, [])

  return (
    <div className="w-full shrink-0">
      <div className="flex flex-col rounded-[18px] border border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] shadow-[0_18px_40px_rgba(31,30,27,0.12)]">
        <div className="flex items-center gap-3 border-b border-[var(--border,#EDE1C6)] px-4 py-2">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text,#1F1E1B)]">
            <PreviewIcon className="h-4 w-4 text-[var(--text-muted,#6B645B)]" aria-hidden="true" />
            Preview
          </span>
          <span className="ml-auto text-xs font-medium uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            {zoomPercent}
          </span>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={contentId}
            onClick={onToggle}
            className="rounded-md text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted,#6B645B)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring,#1A73E8)]"
          >
            {open ? 'Hide' : 'Show'}
          </button>
        </div>
        <div id={contentId} aria-hidden={!open} className={open ? 'flex flex-col' : 'hidden'}>
          <div
            tabIndex={preview ? 0 : -1}
            aria-label={preview ? preview.alt : 'No image selected'}
            className="relative aspect-[4/3] w-full overflow-hidden rounded-[16px] p-3 outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,#1A73E8)]"
            onWheel={handleWheel}
            onPointerDown={handlePreviewPointerDown}
            onPointerMove={handlePreviewPointerMove}
            onPointerUp={releasePreviewPointer}
            onPointerLeave={releasePreviewPointer}
            onPointerCancel={releasePreviewPointer}
            onClick={(event) => {
              if (event.detail !== 0) return
              emitPanFromRelative(0.5, 0.5)
            }}
          >
            <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[12px] border border-[var(--border,#EDE1C6)] bg-[var(--placeholder-bg-beige,#F3EBDD)]">
              {preview ? (
                <div
                  className="relative flex h-full w-full items-center justify-center"
                  style={previewEffectStyle}
                >
                  {imageSrc ? (
                    <img src={imageSrc} alt={preview.alt} className="max-h-full max-w-full object-contain" />
                  ) : (
                    <RawPlaceholder ratio={preview.placeholderRatio} title={preview.alt} fit="contain" />
                  )}
                  {optimisticEffect?.overlayColor ? (
                    <span
                      className="pointer-events-none absolute inset-0 rounded-[12px]"
                      style={{
                        backgroundColor: optimisticEffect.overlayColor,
                        opacity: optimisticEffect.overlayOpacity ?? 0,
                        mixBlendMode: 'soft-light',
                        transition: 'opacity 160ms ease',
                      }}
                    />
                  ) : null}
                </div>
              ) : (
                <p className="px-4 text-center text-sm text-[var(--text-muted,#6B645B)]">
                  {previewMessage}
                </p>
              )}
              {preview && viewport ? (
                <span className="pointer-events-none absolute inset-0">
                  <span
                    className="absolute rounded-[6px] border border-[var(--focus-ring,#1A73E8)] bg-[rgba(26,115,232,0.12)]"
                    style={indicatorStyle ?? undefined}
                  />
                </span>
              ) : null}
            </div>
            {null}
          </div>
          <div className="flex items-center justify-center gap-3 border-t border-[var(--border,#EDE1C6)] px-3 py-3">
            <InspectorPreviewControlButton
              label="Zoom out"
              icon={<MinusIcon className="h-4 w-4" aria-hidden="true" />}
              onClick={onZoomOut}
              disabled={controlsDisabled || !canZoomOut}
            />
            <InspectorPreviewControlButton
              label="Fit to canvas"
              icon={<FrameIcon className="h-4 w-4" aria-hidden="true" />}
              onClick={onZoomReset}
              disabled={!hasSelection}
            />
            <InspectorPreviewControlButton
              label="Zoom in"
              icon={<PlusIcon className="h-4 w-4" aria-hidden="true" />}
              onClick={onZoomIn}
              disabled={controlsDisabled || !canZoomIn}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

type InspectorPreviewControlButtonProps = {
  label: string
  icon: React.ReactNode
  onClick: () => void
  disabled?: boolean
}

function InspectorPreviewControlButton({
  label,
  icon,
  onClick,
  disabled,
}: InspectorPreviewControlButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border,#EDE1C6)] text-[var(--text,#1F1E1B)] transition hover:border-[var(--text,#1F1E1B)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring,#1A73E8)] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="sr-only">{label}</span>
      {icon}
    </button>
  )
}

type InspectorSectionProps = {
  id: string
  icon: React.ReactNode
  label: string
  open: boolean
  onToggle: () => void
  children: React.ReactNode
  grow?: boolean
}

const InspectorSection = React.forwardRef<HTMLDivElement | null, InspectorSectionProps>(
  function InspectorSection({ id, icon, label, open, onToggle, children, grow = false }, ref) {
    const growClasses = grow && open ? 'flex-1 min-h-0' : ''
    return (
      <section
        id={id}
        ref={ref}
        tabIndex={-1}
        className={`flex shrink-0 flex-col rounded-[18px] border border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] shadow-[0_18px_40px_rgba(31,30,27,0.12)] ${growClasses}`}
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-content`}
          onClick={onToggle}
          className="flex items-center gap-3 px-4 py-2 text-sm font-semibold text-[var(--text,#1F1E1B)]"
        >
          <span className="inline-flex items-center gap-2">
            <span className="text-[var(--text-muted,#6B645B)]">{icon}</span>
            {label}
          </span>
          <span className="ml-auto text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            {open ? 'Hide' : 'Show'}
          </span>
        </button>
        <div
          id={`${id}-content`}
          aria-hidden={!open}
          className={`${open ? `${grow ? 'flex flex-col overflow-y-auto ' : ''}px-4 pb-4 pt-1` : 'hidden'} ${growClasses}`}
        >
          {children}
        </div>
      </section>
    )
  }
)

type KeyDataRow = { label: string; value: React.ReactNode }

function KeyDataGrid({ rows }: { rows: KeyDataRow[] }) {
  return (
    <dl className="space-y-3">
      {rows.map((row, index) => (
        <div key={`${row.label}-${index}`} className="flex items-start gap-4 text-sm">
          <dt className="w-32 flex-shrink-0 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            {row.label}
          </dt>
          <dd className="flex-1 min-w-0 break-words text-right text-sm font-semibold text-[var(--text,#1F1E1B)]">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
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
      {value}
    </span>
  )
}

function formatRatingValue(value?: number | null): string {
  if (typeof value !== 'number' || Number.isNaN(value) || value <= 0) return 'Unrated'
  return `${value} / 5`
}

function InspectorRail({
  onExpand,
  onKeyData,
  onProjects,
  onMetadata,
}: {
  onExpand: () => void
  onKeyData: () => void
  onProjects?: () => void
  onMetadata: () => void
}) {
  return (
    <div
      role="toolbar"
      aria-label="Image Details panel rail"
      className="pointer-events-auto flex h-full w-full flex-col items-center rounded-[var(--r-lg,20px)] border border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] px-1 py-3 shadow-[0_20px_40px_rgba(31,30,27,0.18)]"
    >
      <div className="flex flex-col items-center gap-2">
        <InspectorRailButton
          icon={<ChevronLeftIcon className="h-4 w-4" />}
          label="Expand Image Details panel"
          onClick={onExpand}
        />
        <RailDivider />
      </div>
      <div className="mt-3 flex flex-1 flex-col items-center gap-2">
        <InspectorRailButton
          icon={<InfoIcon className="h-4 w-4" />}
          label="Key data"
          onClick={onKeyData}
        />
        {onProjects ? (
          <InspectorRailButton
            icon={<FolderIcon className="h-4 w-4" />}
            label="Also in"
            onClick={onProjects}
          />
        ) : null}
        <InspectorRailButton
          icon={<CameraIcon className="h-4 w-4" />}
          label="Metadata"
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
            aria-label={`Use adjustments of ${project.name}`}
            onClick={async () => {
              setBusy(true)
              await onUseAdjustments(project)
              setBusy(false)
            }}
            className="inline-flex min-h-9 flex-none items-center rounded-full border border-[var(--border,#EDE1C6)] px-4 text-[12px] font-semibold text-[var(--text,#1F1E1B)] transition hover:border-[var(--text,#1F1E1B)] disabled:opacity-60"
          >
            Use adjustments
          </button>
        </li>
      ))}
    </ul>
  )
}
