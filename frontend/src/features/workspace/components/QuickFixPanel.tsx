import SwitchRow from '../../../components/SwitchRow'
import React, { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ActiveGroupContext,
  ChangedGroupsContext,
  OnLayerContext,
  ShownGroupsContext,
  ToolActionsContext,
  type ToolActions,
} from './QuickFixGroup'
import {
  QuickFixGroupKey,
  QuickFixState,
  createDefaultQuickFixState,
  describeReset,
  focusLayer,
  hasMix,
  hasQuickFixAdjustments,
  isQuickFixGroupDefault,
  unfocusLayer,
} from '../quickFixState'
import { CropBar } from './CropControls'
import { LinesBar } from './PerspectiveControls'
import { EditActions, UndoIcon } from './EditActions'
import {
  isLayerTool,
  isStacked,
  lastTools,
  NOT_HIDDEN,
  rememberTool,
  TAB_KEY,
  TOOL_TABS,
  TOOLS,
  type ToolTab,
} from './editTools'
import Tabs from '../../../components/Tabs'
import { useShared } from '../../../shared/hooks/useShared'
import { useRemembered } from '../../../shared/hooks/useRemembered'
import { useLowHeight } from '../../../shared/hooks/useLowHeight'
import { useScrollEdges } from '../../../shared/hooks/useScrollEdges'
import { MaskIcon, RetouchIcon } from '../../../shared/icons/EditPartIcons'
import { EditPanelContext, type CropInPanel, type EditPanel } from './editContext'
import { useLiveEdits } from './useLiveEdits'
import { HistogramIcon } from './PhotoTonesPanel'
import type { VersionsOf } from './VersionsTool'
import { withoutGroup } from '../perspective/framing'
import type { LineTool } from '../perspective/useLineTool'
import type { ProfilePhoto } from './ProfileTool'
import { LayersOfPhoto, MaskOfLayer, WholeLayerOpacity } from './tools/LayersGroup'
import { VersionsButton, VersionsGroup } from './tools/VersionsGroup'
import { DevelopPart } from './parts/DevelopPart'
import { LightPart } from './parts/LightPart'
import { ColorPart } from './parts/ColorPart'
import { CropPart } from './parts/CropPart'
import { DetailPart } from './parts/DetailPart'
import { LooksPart } from './parts/LooksPart'
import { LocalPart } from './parts/LocalPart'
import { isDrawn } from '../layers/layerState'
import type { LocalEdits } from '../layers/useLocalEdits'
import type { QuickFixAction } from '../autoActions'
import type { MirrorAxis } from '../cropUtils'
import type { Look } from '../lookSteps'
import { useServerIsOld } from '../../../shared/hooks/useServerIsOld'
import { keyLabel } from '../../../shared/keyboard'
import { t } from '../../../shared/i18n'
import { scrollBehavior } from '../../../shared/showOpened'

const TOOLS_ID = 'workspace-edit-tools'

/** In rem. Below, the parts, a fixed bar and two controls do not fit below each other. */
const LOW_ON_PHONE = 18
const LOW_ON_DESKTOP = 12

type QuickFixPanelProps = {
  /** One tool at a time, chosen in a bar. For phones. */
  compact?: boolean
  hasSelection: boolean
  selectionCount: number
  /** The open photo. RAW photos have camera profiles. */
  photo?: ProfilePhoto | null
  /** What there is to know about the open photo before it is edited. */
  note?: React.ReactNode
  /** Whether to offer the development of film. What it works with is in a context. */
  film?: boolean
  /** Whether the photo is known to be a scan of film. */
  scan?: boolean
  /** Turns on the tools for scans of film. Undefined if they are on or cannot be changed. */
  onUseAnalogTools?: () => void
  /** Counts how often the user asked for it with its key. See `openFilmTool`. */
  filmAsked?: number
  /** The controls for the crop. */
  crop?: CropInPanel
  /** Lines that straighten the photo. */
  lines?: LineTool
  /** Width / height of the whole photo. */
  photoRatio?: number
  /** Quarters of a full turn, clockwise. */
  onTurn?: (quarters: 1 | 3) => void
  onMirror?: (axis: MirrorAxis) => void
  /** Sets the values of a tool to those that suit the photo. */
  onAuto?: (action: QuickFixAction) => void
  cropping: boolean
  /** Layers, masks and repairs. Without it, they are not offered. */
  local?: LocalEdits
  quickFixState: QuickFixState | null
  onQuickFixChange: (updater: (prev: QuickFixState) => QuickFixState, description?: string) => void
  onQuickFixGroupReset: (group: QuickFixGroupKey) => void
  onQuickFixGlobalReset: () => void
  /** How many photos get the changes, with the open one. */
  editedCount?: number
  /** Whether any of them has edits. Without it, only the open photo counts. */
  canReset?: boolean
  /** Null takes the look away. Without it, looks are not offered. */
  onApplyLook?: (look: Look | null) => void
  /** Says something at the lower edge of the page, where it moves nothing. */
  onNotify?: (message: string) => void
  /** Reads a color chart in the open photo. Without it, this is not offered. */
  onUseChart?: () => void
  /** Whose versions to offer. Without it, there are none. */
  versions?: VersionsOf
  previewBusy: boolean
  onLiveStateChange?: (state: QuickFixState | null) => void
  onAdjustingChange?: (isAdjusting: boolean) => void
  applyToSelection?: boolean
  onApplyToSelectionChange?: (apply: boolean) => void
  canUndo?: boolean
  canRedo?: boolean
  onUndo?: () => void
  onRedo?: () => void
  /** How bright the photo is, above the tools. */
  histogram?: React.ReactNode
  /** Shows it on the photo instead, which leaves the room to the tools of a phone. */
  histogramSwitch?: { on: boolean; disabled?: boolean; onToggle: () => void }
  /** Undefined if there is nothing to copy or to paste. */
  onCopyEdits?: () => void
  onPasteEdits?: () => void
}

const MIXED = ' (mixed)'

/** The groups that differ from a photo without edits, as one text that is easy to compare. */
function changesIn(whole: QuickFixState, layerId: string | null): string {
  const state = focusLayer(whole, layerId)
  const groups = new Set(TOOLS.map(({ group }) => group))
  const changed = [...groups].filter((group) => group && !isQuickFixGroupDefault(state, group))
  return changed.join(' ') + (hasMix(state.blackWhite) ? MIXED : '')
}

function QuickFixPanelComponent({
  compact = false,
  hasSelection,
  selectionCount,
  photo = null,
  note,
  film = false,
  scan = false,
  onUseAnalogTools,
  filmAsked = 0,
  crop,
  lines,
  photoRatio,
  onTurn,
  onMirror,
  onAuto: onAutoPhoto,
  cropping,
  local,
  quickFixState,
  onQuickFixChange,
  onQuickFixGroupReset: onPhotoGroupReset,
  onQuickFixGlobalReset,
  editedCount = 1,
  canReset,
  onApplyLook,
  onNotify,
  onUseChart,
  versions,
  previewBusy,
  onLiveStateChange,
  onAdjustingChange,
  applyToSelection = false,
  onApplyToSelectionChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  histogram,
  histogramSwitch,
  onCopyEdits,
  onPasteEdits,
}: QuickFixPanelProps) {
  const quickFix = useMemo(() => quickFixState ?? createDefaultQuickFixState(), [quickFixState])
  const [chosenTab, setTab] = useRemembered<ToolTab | ''>(
    TAB_KEY,
    TOOL_TABS.map(({ value }) => value),
    ''
  )
  const [chosenTools, setTools] = useState(lastTools)
  const toolsRef = useScrollEdges<HTMLDivElement>()
  // An open panel goes to the tool. A panel that opens now reads it from its memory.
  const [seenAsked, setSeenAsked] = useState(filmAsked)
  if (filmAsked !== seenAsked) {
    setSeenAsked(filmAsked)
    setTab('develop')
  }
  const hasProfiles = photo?.type === 'RAW' && !photo.onPhone
  // Until somebody chooses a part, the first photo decides. The next one does not change it.
  const [firstTab, setFirstTab] = useState<ToolTab | null>(null)
  if (!firstTab && photo && quickFixState) setFirstTab(hasProfiles || scan ? 'develop' : 'light')
  // The tool stays chosen for the next RAW photo.
  const layerId = local?.layer?.id ?? null
  // The sliders act on the chosen layer. What concerns the whole photo is gray then, and is not
  // in the bar of a phone, which has no room for it.
  const onLayer = layerId !== null
  // Color grading does the same and more. Photos that were toned with it can still change it.
  const splitToned = !isQuickFixGroupDefault(focusLayer(quickFix, layerId), 'splitToning')
  const mode = focusLayer(quickFix, layerId).blackWhite.enabled ? 'gray' : 'color'
  // The mask is a part before the others: so the sliders of the layer have as much room as those of
  // the photo, and a phone has the tools for the mask where a wide screen has them.
  const lookingFor = local?.tool?.type === 'object'
  const hasMask = onLayer || lookingFor
  const [maskWanted, setMaskWanted] = useState(false)
  const maskTool =
    local?.tool?.type === 'mask' || local?.tool?.type === 'object' || local?.tool?.type === 'place'
      ? local.tool
      : null
  const [seenMaskTool, setSeenMaskTool] = useState(maskTool)
  // Whoever takes a tool for the mask, also with a key, wants to see what it can.
  if (maskTool !== seenMaskTool) {
    setSeenMaskTool(maskTool)
    if (maskTool) setMaskWanted(true)
  }
  const offered = TOOLS.filter(
    ({ title, group, only }) =>
      (!only || only === mode) &&
      (group !== 'splitToning' || splitToned) &&
      ((group !== 'profile' && group !== 'calibration') || hasProfiles) &&
      (group !== 'film' || film) &&
      (title !== t('Looks') || onApplyLook) &&
      (local || (group !== 'layers' && group !== 'retouch')) &&
      // On a wide screen, the layers are above the tools.
      (compact || group !== 'layers') &&
      (!compact || !onLayer || isLayerTool(group))
  )
  // Its controls must not disappear while the frame is on the photo.
  const inCrop = Boolean(crop && cropping)
  const showsMask = hasMask && maskWanted && !inCrop
  const tabs = TOOL_TABS.filter(({ value }) =>
    // Parts without anything for a layer are not offered while one is chosen.
    offered.some(
      ({ tab, group }) =>
        tab === value && (!hasMask || isLayerTool(group) || (inCrop && value === 'crop'))
    )
  )
  const usualTab = tabs.find(({ value }) => value === (chosenTab || firstTab))?.value ?? 'light'
  const tab = inCrop ? 'crop' : usualTab
  const changeTab = (next: ToolTab | 'mask') => {
    // Whoever goes on is done, and one step brings the earlier crop back.
    if (inCrop && next !== 'crop') crop?.onDone()
    // The brush stays ready while adjusting the same layer.
    if (showsMask && next !== 'mask' && maskTool && local?.part?.type !== 'brush')
      local?.endTool()
    setMaskWanted(next === 'mask')
    if (next !== 'mask') setTab(next)
  }
  const tools = offered.filter((tool) => tool.tab === tab)
  const stacked = isStacked(tab)
  const tool = (tools.find(({ title }) => title === chosenTools[tab]) ?? tools[0]).title
  const panelRef = useRef<HTMLDivElement>(null)
  const [scrollerRef, low] = useLowHeight<HTMLDivElement>(compact ? LOW_ON_PHONE : LOW_ON_DESKTOP)
  const shownTab = useRef<string | null>(null)
  const photoId = photo?.id
  // On a phone with large text, all of it scrolls. Whoever chooses another tool of the same part
  // wants its controls, which begin below the parts.
  const showToolRow = useCallback(() => {
    const row = panelRef.current?.previousElementSibling
    const sheet = panelRef.current?.parentElement
    if (compact && sheet && row instanceof HTMLElement)
      sheet.scrollTop = row.offsetTop - sheet.offsetTop
  }, [compact])
  // What somebody reads next begins at the top, before the browser draws it.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    panel.scrollTop = 0
    const shown = `${photoId} ${showsMask ? 'mask' : tab}`
    if (shownTab.current === shown) showToolRow()
    else if (compact && panel.parentElement) panel.parentElement.scrollTop = 0
    shownTab.current = shown
  }, [compact, tab, tool, photoId, showsMask, showToolRow])
  const openLayerSliders = () => {
    changeTab('light')
    if (panelRef.current) panelRef.current.scrollTop = 0
  }
  const onAuto = onLayer ? undefined : onAutoPhoto
  const chooseTool = (title: string, button: HTMLElement) => {
    if (inCrop && title !== tool) crop?.onDone()
    if (title === tool) showToolRow()
    rememberTool(tab, title)
    setTools(lastTools())
    button.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: scrollBehavior() })
  }

  const controlsDisabled = !hasSelection || !quickFixState
  const disableMessage = !hasSelection ? t('Select a photo to start adjusting it.') : null
  const hasAdjustments = canReset ?? (quickFixState ? hasQuickFixAdjustments(quickFixState) : false)
  const { live, change, slideWhole, sliderEvents } = useLiveEdits({
    photoId: photoId ?? null,
    stored: quickFixState,
    saved: quickFix,
    disabled: controlsDisabled,
    onChange: onQuickFixChange,
    onLiveStateChange,
    onAdjustingChange,
  })
  // Not the values themselves, so that the panel is not drawn while a slider moves.
  const changedOnes = useShared(live, (draft) => changesIn(draft ?? quickFix, layerId))
  const painted = useShared(live, (draft) => (draft ?? quickFix).layers.some(isDrawn))
  const withoutTool = (state: QuickFixState, group: QuickFixGroupKey) =>
    unfocusLayer(state, layerId, withoutGroup(focusLayer(state, layerId), group, photoRatio))
  const actionsOf = (title: string): ToolActions => {
    const group = TOOLS.find((known) => known.title === title)?.group
    if (!group || group === 'layers' || controlsDisabled) return {}
    // The buttons keep their place, so that the controls of the crop do not move.
    if (cropping)
      return {
        waiting: true,
        onReset: () => {},
        onHide: NOT_HIDDEN.includes(group) ? undefined : () => {},
      }
    return {
      onReset: () => {
        // Like "None", remove each photo's own look, including its profile and layers.
        if (group === 'look' && onApplyLook) return onApplyLook(null)
        if (onLayer)
          change(
            (prev) => withoutTool(prev, group),
            describeReset(group, focusLayer(live.get() ?? quickFix, layerId))
          )
        else onPhotoGroupReset(group)
      },
      // The photo itself does not change, only what is shown of it.
      onHide:
        onLiveStateChange && !NOT_HIDDEN.includes(group)
          ? (hidden) => onLiveStateChange(hidden ? withoutTool(quickFix, group) : null)
          : undefined,
    }
  }

  const slide = (updater: (draft: QuickFixState) => QuickFixState) => {
    // The color of the mask would hide what the slider does.
    if (local?.showMask) local.setShowMask(false)
    slideWhole((prev) => unfocusLayer(prev, layerId, updater(focusLayer(prev, layerId))))
  }

  const historyButtons =
    compact && (onUndo || onRedo) ? (
      <div className="ml-auto flex flex-shrink-0 items-center gap-1 border-l border-border pl-1">
        {histogramSwitch ? (
          <button
            type="button"
            aria-pressed={histogramSwitch.on}
            disabled={histogramSwitch.disabled}
            onClick={histogramSwitch.onToggle}
            aria-label={t('Histogram')}
            title={t('Histogram')}
            className="icon-button icon-button--plain"
          >
            <HistogramIcon />
          </button>
        ) : null}
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          aria-label={t('Undo')}
          title={keyLabel(t('Undo (Ctrl+Z)'))}
          className="icon-button icon-button--plain"
        >
          <UndoIcon className="h-5 w-5" />
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          aria-label={t('Redo')}
          title={keyLabel(t('Redo (Ctrl+Shift+Z)'))}
          className="icon-button icon-button--plain"
        >
          <UndoIcon className="h-5 w-5 -scale-x-100" />
        </button>
      </div>
    ) : null
  const several = editedCount > 1
  const resetLabel = several ? t('Reset {editedCount} photos', { editedCount }) : t('Reset all')
  const resetHint = onLayer
    ? t('Only for the whole photo')
    : several
      ? hasAdjustments
        ? t('Removes all edits of {editedCount} photos, with their crops.', { editedCount })
        : t('These photos have no edits.')
      : hasAdjustments
        ? t('Reset removes all edits of this photo.')
        : t('This photo has no edits.')
  const canResetAll = !onLayer && !controlsDisabled && hasAdjustments

  const serverIsOld = useServerIsOld()
  const editPanel: EditPanel = {
    compact,
    live,
    layerId,
    saved: quickFix,
    stored: quickFixState,
    disabled: controlsDisabled,
    cropping,
    serverIsOld,
    onLayer,
    photo,
    hasFilm: film,
    onUseAnalogTools,
    local,
    versions,
    sliderEvents,
    slide,
    slideWhole,
    change,
    onAuto,
    crop,
    lines,
    photoRatio,
    onTurn,
    onMirror,
    onApplyLook,
    onNotify,
    onUseChart,
    onResetGroup: onPhotoGroupReset,
  }

  const cropBar =
    crop && (inCrop || (tab === 'crop' && !onLayer && (!compact || tool === t('Crop & Align')))) ? (
      <CropBar
        {...crop}
        active={inCrop}
        fixed={!low}
        disabled={controlsDisabled}
        cropped={!isQuickFixGroupDefault(quickFix, 'crop')}
      />
    ) : null
  const inGeometry = compact && tab === 'crop' && tool === t('Geometry') && !onLayer
  const linesBar =
    lines && !inCrop && (lines.active || inGeometry) ? (
      <LinesBar tool={lines} disabled={controlsDisabled || serverIsOld} fixed={!low} />
    ) : null
  const bar = linesBar ?? cropBar
  // Without room, the bar comes right after the tools, and all of it scrolls.
  const barInside = compact && low

  const panel = (
    <div
      ref={panelRef}
      id={TOOLS_ID}
      className={`flex flex-col ${barInside ? 'flex-none' : 'flex-1 overflow-y-auto overflow-x-hidden'} ${
        compact ? 'min-h-0 gap-3 px-1 py-3' : 'min-h-60'
      }`}
    >
      {note && !disableMessage ? (
        <div className={compact ? 'px-1' : 'px-4 py-2'}>{note}</div>
      ) : null}
      {disableMessage ? (
        <div className="px-4 py-3 text-xs text-text-muted">{disableMessage}</div>
      ) : null}

      {!disableMessage && selectionCount > 1 ? (
        <div className={compact ? 'px-1' : 'px-4 py-1'}>
          {onApplyToSelectionChange ? (
            <SwitchRow
              label={t('Edit all {selectionCount} selected photos', { selectionCount })}
              checked={applyToSelection}
              onChange={onApplyToSelectionChange}
            />
          ) : null}
          {/* The switch says it already, unless the open photo is not one of the selected. */}
          {onApplyToSelectionChange && (!several || editedCount === selectionCount) ? null : (
            <p role="status" className="text-caption text-text-muted">
              {several
                ? t('Changes apply to {editedCount} photos.', { editedCount })
                : t('Changes apply only to the open photo.')}
            </p>
          )}
        </div>
      ) : null}

      {compact && onLayer && (showsMask || tool !== t('Layers')) ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted px-4 py-1 text-xs text-text ${barInside ? '' : 'sticky top-0 z-10'}`}
        >
          <span className="min-w-0 flex-1 basis-32 truncate">
            {t('Editing')} <strong>{local?.layer?.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => local?.selectLayer(null)}
            className="btn btn--plain btn--compact"
          >
            {t('Whole photo')}
          </button>
        </div>
      ) : null}

      {/* All of them stay here, and those that are not chosen show nothing: so they keep what was
          chosen in them. */}
      {showsMask ? <MaskOfLayer /> : null}
      {onLayer && !showsMask && tab === 'light' ? <WholeLayerOpacity /> : null}
      <DevelopPart />
      <LightPart />
      <ColorPart />
      <CropPart />
      <DetailPart />
      <LooksPart />
      <LocalPart onMask={() => setMaskWanted(true)} onWholePhoto={openLayerSliders} />

      {barInside ? bar : null}
      {compact && !onLayer ? <VersionsGroup /> : null}
      {compact && !onLayer ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-3 text-xs text-text-muted">
          <span className="min-w-0 flex-1">{resetHint}</span>
          <button
            type="button"
            onClick={onQuickFixGlobalReset}
            disabled={!canResetAll}
            className="btn btn--secondary btn--compact"
          >
            {resetLabel}
          </button>
        </div>
      ) : null}
    </div>
  )

  const changedTools = quickFixState
    ? TOOLS.filter(({ group }) => group && changedOnes.split(' ').includes(group))
    : []
  // Black and white itself is a choice and no value of the mix, so there is nothing to reset.
  const changedTitles = changedTools
    .filter(({ group }) => group !== 'blackWhite' || changedOnes.endsWith(MIXED))
    .map(({ title }) => title)
  const tabBar = (
    <Tabs
      label={t('Parts of the edits')}
      panelId={TOOLS_ID}
      tabs={[
        ...(hasMask ? [{ value: 'mask' as const, label: t('Mask'), icon: MaskIcon }] : []),
        ...tabs.map(({ value, label, icon }) => ({
          value,
          // The layers are not in it on a wide screen, so it has only one tool.
          ...(value === 'local' && !compact
            ? { label: t('Retouch'), icon: RetouchIcon }
            : { label, icon }),
          changed: changedTools.some(
            (changed) =>
              changed.tab === value &&
              offered.includes(changed) &&
              // What only the whole photo has is no change of a layer.
              (!onLayer || isLayerTool(changed.group))
          ),
        })),
      ]}
      value={showsMask ? 'mask' : tab}
      onChange={changeTab}
    />
  )
  const withContext = (children: React.ReactNode) => (
    <EditPanelContext.Provider value={editPanel}>
      <ToolActionsContext.Provider value={actionsOf}>
        <ChangedGroupsContext.Provider value={changedTitles}>
          <OnLayerContext.Provider value={onLayer}>
            <ShownGroupsContext.Provider value={showsMask ? [] : tools.map(({ title }) => title)}>
              {children}
            </ShownGroupsContext.Provider>
          </OnLayerContext.Provider>
        </ChangedGroupsContext.Provider>
      </ToolActionsContext.Provider>
    </EditPanelContext.Provider>
  )

  if (!compact)
    return withContext(
      // With little height or large text, all of it scrolls, so that a tool always has room.
      <div
        ref={scrollerRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden"
      >
        <EditActions
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={onUndo}
          onRedo={onRedo}
          onCopy={onCopyEdits}
          painted={painted}
          onPaste={onPasteEdits}
          versions={<VersionsButton />}
          reset={{
            label: resetLabel,
            hint: resetHint,
            onReset: canResetAll ? onQuickFixGlobalReset : undefined,
          }}
          busy={previewBusy}
        />
        {histogram}
        {local && !disableMessage ? (
          // It stays in sight, so that nobody changes the whole photo by mistake.
          <div className="max-h-[65%] flex-shrink-0 overflow-y-auto border-b border-border-strong bg-surface-subtle px-4 py-1.5">
            <LayersOfPhoto onWholePhoto={openLayerSliders} />
          </div>
        ) : null}
        <div className="flex-shrink-0 px-2 py-1.5">{tabBar}</div>
        {panel}
        {bar}
      </div>
    )

  return withContext(
    // With large text, a fixed bar and the parts would leave no room for a tool: all of it scrolls.
    <div
      ref={scrollerRef}
      className={`flex min-h-0 flex-1 flex-col ${barInside ? 'overflow-y-auto overflow-x-hidden' : ''}`}
    >
      <div className="flex-shrink-0">{tabBar}</div>
      {/* Always there, so that the tools do not move when another part is chosen. With large text,
          the whole line scrolls: the tools would only get the rest beside the buttons. */}
      <div className="no-scrollbar flex flex-shrink-0 items-center overflow-x-auto border-b border-border">
        {tools.length > 1 && !stacked && !showsMask ? (
          <div
            ref={toolsRef}
            role="group"
            aria-label={t('Tools')}
            className="scrolls-on flex min-w-36 flex-1 gap-1 overflow-x-auto"
          >
            {tools.map(({ title, label }) => (
              <button
                key={title}
                type="button"
                aria-pressed={tool === title}
                onClick={(event) => chooseTool(title, event.currentTarget)}
                className={`relative h-control min-w-control flex-shrink-0 px-2 text-[0.8125rem] font-semibold ${
                  tool === title
                    ? 'text-text shadow-[inset_0_-2px_0_var(--primary)]'
                    : 'text-text-muted'
                }`}
              >
                {label}
                {changedTitles.includes(title) ? ' ' : null}
                {changedTitles.includes(title) ? (
                  <span
                    role="img"
                    aria-label={t('changed')}
                    className="absolute right-1 top-1.5 h-1.5 w-1.5 rounded-full bg-primary"
                  />
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
        {historyButtons}
      </div>
      <ActiveGroupContext.Provider value={stacked ? null : tool}>
        {panel}
      </ActiveGroupContext.Provider>
      {barInside ? null : bar}
    </div>
  )
}

export const QuickFixPanel = memo(QuickFixPanelComponent)
