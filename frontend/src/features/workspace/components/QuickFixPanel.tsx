import SwitchRow from '../../../components/SwitchRow'
import React, { memo, useMemo, useState } from 'react'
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
  focusLayer,
  hasQuickFixAdjustments,
  isQuickFixGroupDefault,
  resetQuickFixGroup,
  unfocusLayer,
} from '../quickFixState'
import { EditActions, UndoIcon } from './EditActions'
import {
  groupsOf,
  isLayerTool,
  isToolChanged,
  lastTools,
  NOT_HIDDEN,
  rememberTool,
  TAB_KEY,
  TOOL_TABS,
  TOOLS,
  type ToolTab,
} from './editTools'
import Tabs from '../../../components/Tabs'
import { useScrollEdges } from '../../../shared/hooks/useScrollEdges'
import { useRemembered } from '../../../shared/hooks/useRemembered'
import { EditPanelContext, type EditPanel } from './editContext'
import { useLiveEdits } from './useLiveEdits'
import { HistogramIcon } from './PhotoTonesPanel'
import type { VersionsOf } from './VersionsTool'
import type { ProfilePhoto } from './ProfileTool'
import { LayersOfPhoto, MaskOfLayer } from './tools/LayersGroup'
import { LightPart } from './parts/LightPart'
import { ColorPart } from './parts/ColorPart'
import { CropPart } from './parts/CropPart'
import { DetailPart } from './parts/DetailPart'
import { LooksPart } from './parts/LooksPart'
import { MaskIcon } from './maskIcons'
import { LocalPart } from './parts/LocalPart'
import { isDrawn } from '../layers/layerState'
import type { LocalEdits } from '../layers/useLocalEdits'
import type { QuickFixAction } from '../autoActions'
import type { MirrorAxis } from '../cropUtils'
import { keyLabel } from '../../../shared/keyboard'
import { t } from '../../../shared/i18n'

const TOOLS_ID = 'workspace-edit-tools'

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
  /** Counts how often the user asked for it with its key. See `openFilmTool`. */
  filmAsked?: number
  onStartCrop: () => void
  /** Quarters of a full turn, clockwise. */
  onTurn?: (quarters: 1 | 3) => void
  onMirror?: (axis: MirrorAxis) => void
  /** Sets the values of a tool to those that suit the photo. */
  onAuto?: (action: QuickFixAction) => void
  cropping: boolean
  /** Layers, masks and repairs. Without it, they are not offered. */
  local?: LocalEdits
  quickFixState: QuickFixState | null
  onQuickFixChange: (updater: (prev: QuickFixState) => QuickFixState) => void
  onQuickFixGroupReset: (group: QuickFixGroupKey) => void
  onQuickFixGlobalReset: () => void
  /** How many photos get the changes, with the open one. */
  editedCount?: number
  /** Whether any of them has edits. Without it, only the open photo counts. */
  canReset?: boolean
  /** Replaces all edits but crop and geometry. Without it, looks are not offered. */
  onApplyLook?: (look: QuickFixState) => void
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
  histogramSwitch?: { on: boolean; onToggle: () => void }
  /** Undefined if there is nothing to copy or to paste. */
  onCopyEdits?: () => void
  onPasteEdits?: () => void
}

function QuickFixPanelComponent({
  compact = false,
  hasSelection,
  selectionCount,
  photo = null,
  note,
  film = false,
  filmAsked = 0,
  onStartCrop,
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
  const [chosenTab, setTab] = useRemembered<ToolTab>(
    TAB_KEY,
    TOOL_TABS.map(({ value }) => value),
    'light'
  )
  const [chosenTools, setTools] = useState(lastTools)
  // An open panel goes to the tool. A panel that opens now reads it from its memory.
  const [seenAsked, setSeenAsked] = useState(filmAsked)
  if (filmAsked !== seenAsked) {
    setSeenAsked(filmAsked)
    setTab('light')
    setTools(lastTools())
  }
  const hasProfiles = photo?.type === 'RAW' && !photo.onPhone
  // The tool stays chosen for the next RAW photo.
  const layerId = local?.layer?.id ?? null
  // The sliders act on the chosen layer. What concerns the whole photo is gray then, and is not
  // in the bar of a phone, which has no room for it.
  const onLayer = layerId !== null
  // Color grading does the same and more. Photos that were toned with it can still change it.
  const splitToned = !isQuickFixGroupDefault(focusLayer(quickFix, layerId), 'splitToning')
  // The mask is a part before the others: so the sliders of the layer have as much room as those of
  // the photo, and a phone has the tools for the mask where a wide screen has them.
  const lookingFor = local?.tool?.type === 'object'
  const hasMask = onLayer || lookingFor
  const [maskWanted, setMaskWanted] = useState(false)
  const maskTool =
    local?.tool?.type === 'mask' || local?.tool?.type === 'object' ? local.tool : null
  const [seenMaskTool, setSeenMaskTool] = useState(maskTool)
  // Whoever takes a tool for the mask, also with a key, wants to see what it can.
  if (maskTool !== seenMaskTool) {
    setSeenMaskTool(maskTool)
    if (maskTool) setMaskWanted(true)
  }
  const showsMask = hasMask && maskWanted
  const offered = TOOLS.filter(
    ({ title, group }) =>
      (group !== 'splitToning' || splitToned) &&
      (group !== 'profile' || hasProfiles) &&
      (group !== 'film' || film) &&
      (title !== t('Looks') || onApplyLook) &&
      (title !== t('Versions') || versions) &&
      (local || (group !== 'layers' && group !== 'retouch')) &&
      // On a wide screen, the layers are above the tools.
      (compact || group !== 'layers') &&
      (!compact || !onLayer || isLayerTool(group))
  )
  const tabs = TOOL_TABS.filter(({ value }) =>
    // Parts without anything for a layer are not offered while one is chosen.
    offered.some(({ tab, group }) => tab === value && (!hasMask || isLayerTool(group)))
  )
  const tab = tabs.some(({ value }) => value === chosenTab) ? chosenTab : 'light'
  const tools = offered.filter((tool) => tool.tab === tab)
  // On a phone, digital photos do not begin with the tool for film, although it is the first.
  const tool = (
    tools.find(({ title }) => title === chosenTools[tab]) ??
    tools.find(({ group }) => group !== 'film') ??
    tools[0]
  ).title
  const toolsRef = useScrollEdges<HTMLDivElement>()
  const onAuto = onLayer ? undefined : onAutoPhoto
  const chooseTool = (title: string, button: HTMLElement) => {
    rememberTool(tab, title)
    setTools(lastTools())
    button.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }

  const controlsDisabled = !hasSelection || !quickFixState
  const disableMessage = !hasSelection ? t('Select a photo to start adjusting it.') : null
  const hasAdjustments = canReset ?? (quickFixState ? hasQuickFixAdjustments(quickFixState) : false)
  const {
    whole: wholeState,
    change,
    slideWhole,
    sliderEvents,
  } = useLiveEdits({
    stored: quickFixState,
    saved: quickFix,
    disabled: controlsDisabled,
    onChange: onQuickFixChange,
    onLiveStateChange,
    onAdjustingChange,
  })
  const displayedState = useMemo(() => focusLayer(wholeState, layerId), [layerId, wholeState])
  const withoutTool = (state: QuickFixState, group: QuickFixGroupKey) =>
    unfocusLayer(
      state,
      layerId,
      groupsOf(group).reduce(resetQuickFixGroup, focusLayer(state, layerId))
    )
  const actionsOf = (title: string): ToolActions => {
    const group = TOOLS.find((known) => known.title === title)?.group
    if (!group || group === 'layers' || controlsDisabled || cropping) return {}
    return {
      onReset: () => {
        if (onLayer) change((prev) => withoutTool(prev, group))
        else for (const key of groupsOf(group)) onPhotoGroupReset(key)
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
            onClick={histogramSwitch.onToggle}
            aria-label={t('Histogram')}
            title={t('Histogram')}
            className="icon-button border-transparent bg-transparent aria-pressed:bg-surface-muted"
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

  const editPanel: EditPanel = {
    compact,
    state: displayedState,
    whole: wholeState,
    saved: quickFix,
    stored: quickFixState,
    disabled: controlsDisabled,
    cropping,
    onLayer,
    photo,
    hasFilm: film,
    local,
    versions,
    sliderEvents,
    slide,
    slideWhole,
    change,
    onAuto,
    onStartCrop,
    onTurn,
    onMirror,
    onApplyLook,
    onUseChart,
    onResetGroup: onPhotoGroupReset,
  }

  const panel = (
    <div
      id={TOOLS_ID}
      className={`flex flex-1 min-h-0 flex-col overflow-y-auto overflow-x-hidden ${
        compact ? 'gap-3 px-1 py-3' : ''
      }`}
    >
      {note && !disableMessage ? (
        <div className={compact ? 'px-1' : 'px-4 py-2'}>{note}</div>
      ) : null}
      {disableMessage ? (
        <div className="px-4 py-3 text-xs text-[var(--text-muted,#6B645B)]">{disableMessage}</div>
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
          <p role="status" className="text-caption text-text-muted">
            {several
              ? t('Changes apply to {editedCount} photos.', { editedCount })
              : t('Changes apply only to the open photo.')}
          </p>
        </div>
      ) : null}

      {compact && onLayer && (showsMask || tool !== t('Layers')) ? (
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border,#EDE1C6)] bg-[var(--sand-100,#F3EBDD)] px-4 py-1 text-xs text-[var(--text,#1F1E1B)]">
          <span className="min-w-0 truncate">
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
      <LightPart />
      <ColorPart />
      <CropPart />
      <DetailPart />
      <LooksPart />
      <LocalPart
        onMask={() => setMaskWanted(true)}
        onWholePhoto={() => {
          // It has no mask to change, and the list has no sliders.
          setMaskWanted(false)
          setTab('light')
        }}
      />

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

  const changedTools = TOOLS.filter(
    ({ group }) => group && quickFixState && isToolChanged(displayedState, group)
  )
  const changedTitles = changedTools.map(({ title }) => title)
  const tabBar = (
    <Tabs
      label={t('Parts of the edits')}
      panelId={TOOLS_ID}
      tabs={[
        ...(hasMask
          ? [{ value: 'mask' as const, label: t('Mask'), ...(compact && { icon: MaskIcon }) }]
          : []),
        ...tabs.map(({ value, label, icon }) => ({
          value,
          // The layers are not in it on a wide screen, so it has only one tool.
          label: value === 'local' && !compact ? t('Retouch') : label,
          // A phone has the width of the bar for all of them, but not for long words.
          ...(compact && { icon }),
          changed: changedTools.some(
            (changed) => changed.tab === value && offered.includes(changed)
          ),
        })),
      ]}
      value={showsMask ? 'mask' : tab}
      onChange={(next) => {
        setMaskWanted(next === 'mask')
        if (next !== 'mask') setTab(next)
      }}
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
      <div className="flex min-h-0 flex-1 flex-col">
        <EditActions
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={onUndo}
          onRedo={onRedo}
          onCopy={onCopyEdits}
          painted={displayedState.layers.some(isDrawn)}
          onPaste={onPasteEdits}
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
            <LayersOfPhoto onWholePhoto={() => setMaskWanted(false)} />
          </div>
        ) : null}
        <div className="flex-shrink-0 px-3 py-1.5">{tabBar}</div>
        {panel}
      </div>
    )

  return withContext(
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-shrink-0">{tabBar}</div>
      {/* Always there, so that the tools do not move when another part is chosen. */}
      <div className="flex flex-shrink-0 items-center border-b border-border">
        {tools.length > 1 && !showsMask ? (
          <div
            ref={toolsRef}
            role="group"
            aria-label={t('Tools')}
            className="scrolls-on flex min-w-0 flex-1 gap-1 overflow-x-auto"
          >
            {tools.map(({ title, label }) => (
              <button
                key={title}
                type="button"
                aria-pressed={tool === title}
                onClick={(event) => chooseTool(title, event.currentTarget)}
                className={`relative h-11 flex-shrink-0 px-3 text-[13px] font-semibold ${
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
      <ActiveGroupContext.Provider value={tool}>{panel}</ActiveGroupContext.Provider>
    </div>
  )
}

export const QuickFixPanel = memo(QuickFixPanelComponent)
