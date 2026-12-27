import SegmentedChoice from '../../../components/SegmentedChoice'
import SwitchRow from '../../../components/SwitchRow'
import MirrorIcon from '../../../components/MirrorIcon'
import TurnIcon from '../../../components/TurnIcon'
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActiveGroupContext,
  ChangedGroupsContext,
  OnLayerContext,
  QuickFixGroup,
  ShownGroupsContext,
  ToolActionsContext,
  type ToolActions,
} from './QuickFixGroup'
import {
  QuickFixGroupKey,
  QuickFixState,
  areQuickFixStatesEqual,
  cloneQuickFixState,
  createDefaultQuickFixState,
  developmentOf,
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
import { useRemembered } from '../../../shared/hooks/useRemembered'
import { formatSigned, SliderControl } from './QuickFixSlider'
import { QuickFixHSL } from './QuickFixHSL'
import { QuickFixCurves } from './QuickFixCurves'
import { HistogramIcon } from './PhotoTonesPanel'
import { QuickFixSplitToning } from './QuickFixSplitToning'
import { BlackWhiteTool, ColorGradingTool, LevelsTool, PointColorTool } from './ToneTools'
import { LayersTool } from './LayersTool'
import { LooksTool } from './LooksTool'
import { VersionsTool, type VersionsOf } from './VersionsTool'
import { ProfileTool, profileTitle, type ProfilePhoto } from './ProfileTool'
import { CalibrationTool, OwnFilms } from '../../color/CalibrationTool'
import { TableTool } from '../../color/TableTool'
import { RetouchTool } from './RetouchTool'
import { FilmTool, FindFrameButton } from '../film/FilmTool'
import { isPicking, type LocalEdits } from '../layers/useLocalEdits'
import type { QuickFixAction } from '../autoActions'
import type { CropDraft, MirrorAxis } from '../cropUtils'
import { CropControls } from './CropControls'
import { GuidesTool } from './GuidesTool'
import { keyLabel } from '../../../shared/keyboard'
import { t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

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
  /** The controls for the crop in the panel. Without it, they are beside the photo. */
  crop?: {
    draft: CropDraft
    /** Also starts to crop. */
    onChange: (draft: CropDraft) => void
    onCancel: () => void
    onDone: () => void
  }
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
  crop,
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
  const [liveState, setLiveState] = useState<QuickFixState | null>(null)
  const liveStateRef = useRef<QuickFixState | null>(null)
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
    setTab('develop')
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
  const tabs = TOOL_TABS.filter(({ value }) => offered.some((tool) => tool.tab === value))
  const usualTab = tabs.some(({ value }) => value === chosenTab) ? chosenTab : 'light'
  // Its controls must not disappear while the frame is on the photo.
  const tab = crop && cropping ? 'crop' : usualTab
  const changeTab = (next: ToolTab) => {
    // Whoever goes on is done, and one step brings the earlier crop back.
    if (crop && cropping && next !== 'crop') crop.onDone()
    if (next !== tab && local && isPicking(local.tool)) local.selectTool(null)
    setTab(next)
  }
  const tools = offered.filter((tool) => tool.tab === tab)
  // On a phone, digital photos do not begin with the tool for film, although it is the first.
  const tool = (
    tools.find(({ title }) => title === chosenTools[tab]) ??
    tools.find(({ group }) => group !== 'film') ??
    tools[0]
  ).title
  const onAuto = onLayer ? undefined : onAutoPhoto
  const chooseTool = (title: string, button: HTMLElement) => {
    rememberTool(tab, title)
    setTools(lastTools())
    button.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }

  useEffect(() => {
    liveStateRef.current = liveState
  }, [liveState])
  const controlsDisabled = !hasSelection || !quickFixState
  const disableMessage = !hasSelection ? t('Select a photo to start adjusting it.') : null
  const hasAdjustments = canReset ?? (quickFixState ? hasQuickFixAdjustments(quickFixState) : false)
  const cropped = quickFixState ? !isQuickFixGroupDefault(quickFixState, 'crop') : false
  const wholeState = liveState ?? quickFix
  const displayedState = useMemo(() => focusLayer(wholeState, layerId), [layerId, wholeState])
  const commitTimeoutRef = useRef<number | null>(null)
  const activePointerRef = useRef<number | null>(null)

  const handleQuickFixValueChange = (updater: (state: QuickFixState) => QuickFixState) => {
    if (controlsDisabled) return
    onQuickFixChange(updater)
  }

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
        if (onLayer) handleQuickFixValueChange((prev) => withoutTool(prev, group))
        else for (const key of groupsOf(group)) onPhotoGroupReset(key)
      },
      // The photo itself does not change, only what is shown of it.
      onHide:
        onLiveStateChange && !NOT_HIDDEN.includes(group)
          ? (hidden) => onLiveStateChange(hidden ? withoutTool(quickFix, group) : null)
          : undefined,
    }
  }

  const clearCommitTimeout = useCallback(() => {
    if (commitTimeoutRef.current !== null) {
      window.clearTimeout(commitTimeoutRef.current)
      commitTimeoutRef.current = null
    }
  }, [])

  const commitLiveState = useCallback(
    (resetDraft: boolean) => {
      if (controlsDisabled) return
      const draft = liveStateRef.current
      if (!draft || !quickFixState) {
        if (resetDraft) setLiveState(null)
        return
      }
      if (areQuickFixStatesEqual(draft, quickFixState)) {
        if (resetDraft) setLiveState(null)
        return
      }
      handleQuickFixValueChange(() => cloneQuickFixState(draft))
      if (resetDraft) setLiveState(null)
    },
    [controlsDisabled, handleQuickFixValueChange, quickFixState]
  )

  const scheduleLiveCommit = useCallback(() => {
    if (controlsDisabled) return
    clearCommitTimeout()
    commitTimeoutRef.current = window.setTimeout(() => {
      commitTimeoutRef.current = null
      // A drag is one step to undo, also with a rest on the way.
      if (activePointerRef.current === null) commitLiveState(true)
    }, 350)
  }, [clearCommitTimeout, commitLiveState, controlsDisabled])

  useEffect(
    () => () => {
      clearCommitTimeout()
    },
    [clearCommitTimeout]
  )

  const updateWholeState = useCallback(
    (updater: (draft: QuickFixState) => QuickFixState) => {
      if (controlsDisabled) return
      setLiveState((prev) => {
        const base = prev ? cloneQuickFixState(prev) : cloneQuickFixState(quickFix)
        return updater(base)
      })
      scheduleLiveCommit()
    },
    [controlsDisabled, quickFix, scheduleLiveCommit]
  )

  const updateLiveState = (updater: (draft: QuickFixState) => QuickFixState) => {
    // The color of the mask would hide what the slider does.
    if (local?.showMask) local.setShowMask(false)
    updateWholeState((prev) => unfocusLayer(prev, layerId, updater(focusLayer(prev, layerId))))
  }

  const handleSliderPointerDown = useCallback(
    (event: React.PointerEvent<Element>) => {
      if (controlsDisabled) return
      activePointerRef.current = event.pointerId
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // Ignore if the browser does not support pointer capture on range inputs
      }
    },
    [controlsDisabled]
  )

  const releasePointer = useCallback(
    (event?: React.PointerEvent<Element>) => {
      const pointerId = event?.pointerId
      if (typeof pointerId === 'number' && activePointerRef.current !== pointerId) return
      const target = event?.currentTarget
      if (typeof pointerId === 'number' && target?.hasPointerCapture?.(pointerId)) {
        target.releasePointerCapture(pointerId)
      }
      activePointerRef.current = null
      clearCommitTimeout()
      commitLiveState(true)
    },
    [clearCommitTimeout, commitLiveState]
  )

  const handleSliderBlur = useCallback(() => {
    if (activePointerRef.current !== null) return
    clearCommitTimeout()
    commitLiveState(true)
  }, [clearCommitTimeout, commitLiveState])

  const adjusting = Boolean(liveState && quickFixState)

  useEffect(() => {
    onAdjustingChange?.(adjusting)
  }, [adjusting, onAdjustingChange])

  useEffect(() => {
    if (!onLiveStateChange) return
    if (!quickFixState || !liveState) {
      onLiveStateChange(null)
      return
    }
    if (areQuickFixStatesEqual(liveState, quickFixState)) {
      onLiveStateChange(null)
    } else {
      onLiveStateChange(liveState)
    }
  }, [liveState, onLiveStateChange, quickFixState])

  useEffect(() => {
    if (!quickFixState) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Drop any in-progress slider draft when the selection changes.
      setLiveState(null)
      return
    }
    const draft = liveStateRef.current
    if (draft && areQuickFixStatesEqual(draft, quickFixState)) {
      return
    }
    if (activePointerRef.current !== null) return
    setLiveState(null)
  }, [quickFixState])

  useEffect(() => {
    if (!controlsDisabled) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Controls are disabled, so discard any stale draft values.
    setLiveState(null)
    onLiveStateChange?.(null)
  }, [controlsDisabled, onLiveStateChange])

  const sliderEvents = {
    onPointerDown: handleSliderPointerDown,
    onPointerUp: (event: React.PointerEvent<Element>) => releasePointer(event),
    onPointerCancel: (event: React.PointerEvent<Element>) => releasePointer(event),
    onBlur: handleSliderBlur,
  }

  useEffect(
    () => () => {
      onLiveStateChange?.(null)
      onAdjustingChange?.(false)
    },
    [onAdjustingChange, onLiveStateChange]
  )

  // The calibration changes the small pictures of the profiles as well.
  const measured = useMemo(
    () => developmentOf({ ...quickFix, profile: { id: null } }) ?? undefined,
    [quickFix]
  )

  const historyButtons =
    compact && (onUndo || onRedo) ? (
      <div className="flex items-center gap-1 border-l border-border pl-1">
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

  const layersTool = local ? (
    <LayersTool
      compact={compact}
      state={wholeState}
      local={local}
      disabled={controlsDisabled || cropping}
      onSlide={updateWholeState}
      sliderEvents={sliderEvents}
    />
  ) : null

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

      {compact && onLayer ? (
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

      {film ? <FilmTool /> : null}

      {hasProfiles ? (
        <QuickFixGroup
          name="Profile"
          title={t('Profile')}
          wholePhotoOnly
          subtitle={quickFix.profile.own?.name ?? profileTitle(quickFix.profile.id)}
        >
          <div className="space-y-4">
            <OwnFilms
              previewSrc={photo.previewSrc}
              value={quickFix.profile.own}
              development={measured}
              disabled={controlsDisabled}
              onChange={(own) =>
                handleQuickFixValueChange((prev) => ({ ...prev, profile: { id: null, own } }))
              }
            />
            <ProfileTool
              key={photo.id}
              photo={photo}
              value={quickFix.profile.id}
              replaced={Boolean(quickFix.profile.own)}
              development={measured}
              disabled={controlsDisabled}
              onChange={(id) => handleQuickFixValueChange((prev) => ({ ...prev, profile: { id } }))}
            />
            <div className="border-t border-border pt-4">
              <CalibrationTool
                photoId={photo.id}
                calibration={quickFix.calibration.camera}
                neutral={quickFix.calibration.neutral}
                disabled={controlsDisabled}
                onChange={(change) =>
                  handleQuickFixValueChange((prev) => ({
                    ...prev,
                    calibration: { ...prev.calibration, ...change },
                  }))
                }
                onUseChart={onUseChart}
              />
            </div>
          </div>
        </QuickFixGroup>
      ) : null}

      <QuickFixGroup
        name="Exposure"
        title={t('Exposure')}
        onAuto={onAuto && !controlsDisabled ? () => onAuto('auto_exposure') : undefined}
      >
        <div className="space-y-4">
          <SliderControl
            label={t('Exposure')}
            value={displayedState.exposure.exposure}
            min={-4}
            max={4}
            steps={160}
            format={(value) => `${formatSigned(value, 2)} EV`}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                exposure: { ...prev.exposure, exposure: value },
              }))
            }
            {...sliderEvents}
            data-testid="quickfix-exposure-slider"
          />
          <SliderControl
            label={t('Midtones')}
            value={displayedState.exposure.brightness}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                exposure: { ...prev.exposure, brightness: value },
              }))
            }
            {...sliderEvents}
          />
          <p className="field-hint">
            {t(
              'Exposure brightens everything, like a longer exposure time. Midtones keeps black and white as they are.'
            )}
          </p>
          <SliderControl
            label={t('Contrast')}
            value={displayedState.exposure.contrast}
            min={0.2}
            max={2}
            center={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                exposure: { ...prev.exposure, contrast: value },
              }))
            }
            {...sliderEvents}
            data-testid="quickfix-contrast-slider"
          />
          <SliderControl
            label={t('Highlights')}
            value={displayedState.exposure.highlights}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                exposure: { ...prev.exposure, highlights: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Shadows')}
            value={displayedState.exposure.shadows}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                exposure: { ...prev.exposure, shadows: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Whites')}
            value={displayedState.exposure.whites}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                exposure: { ...prev.exposure, whites: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Blacks')}
            value={displayedState.exposure.blacks}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                exposure: { ...prev.exposure, blacks: value },
              }))
            }
            {...sliderEvents}
          />
        </div>
      </QuickFixGroup>

      <BlackWhiteTool
        state={displayedState.blackWhite}
        onChange={(updater) =>
          updateLiveState((prev) => ({ ...prev, blackWhite: updater(prev.blackWhite) }))
        }
        disabled={controlsDisabled}
        sliderEvents={sliderEvents}
      />

      <QuickFixGroup
        name="Color"
        title={t('Color')}
        onAuto={onAuto && !controlsDisabled ? () => onAuto('auto_white_balance') : undefined}
      >
        <div className="space-y-4">
          <SliderControl
            label={t('Temperature')}
            value={displayedState.color.temperature}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                color: { ...prev.color, temperature: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Tint')}
            value={displayedState.color.tint}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                color: { ...prev.color, tint: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Vibrance')}
            value={displayedState.color.vibrance}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                color: { ...prev.color, vibrance: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Saturation')}
            value={displayedState.color.saturation}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                color: { ...prev.color, saturation: value },
              }))
            }
            {...sliderEvents}
          />
        </div>
      </QuickFixGroup>

      <QuickFixGroup
        name="Crop & Align"
        title={t('Crop & Align')}
        wholePhotoOnly
        alwaysOpen={Boolean(crop && cropping)}
      >
        {crop ? (
          <div className="mb-3 border-b border-border pb-3">
            <CropControls
              key={crop.draft.assetId}
              draft={crop.draft}
              onChange={crop.onChange}
              onCancel={crop.onCancel}
              onDone={crop.onDone}
              panel={{ active: cropping, disabled: controlsDisabled, cropped }}
            />
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          {crop ? null : (
            <button
              type="button"
              disabled={controlsDisabled || cropping}
              onClick={onStartCrop}
              className="btn btn--secondary btn--compact flex-1"
            >
              {cropped ? t('Change crop') : t('Crop photo')}
            </button>
          )}
          {onAuto ? (
            <button
              type="button"
              disabled={controlsDisabled || cropping}
              onClick={() => onAuto('auto_crop')}
              className="btn btn--secondary btn--compact flex-1"
            >
              {t('Straighten')}
            </button>
          ) : null}
        </div>
        {onTurn ? (
          <div className="mt-2 grid grid-cols-2 gap-2">
            {([3, 1] as const).map((quarters) => (
              <button
                key={quarters}
                type="button"
                title={quarters === 1 ? 'R' : t('Shift + R')}
                disabled={controlsDisabled || cropping}
                onClick={() => onTurn(quarters)}
                className="btn btn--secondary btn--compact"
              >
                <TurnIcon left={quarters === 3} className="h-4 w-4" />
                {quarters === 1 ? t('Turn right') : t('Turn left')}
              </button>
            ))}
          </div>
        ) : null}
        {onMirror ? (
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(['horizontal', 'vertical'] as const).map((axis) => (
              <button
                key={axis}
                type="button"
                title={
                  axis === 'horizontal'
                    ? t('Left and right change places')
                    : t('Top and bottom change places')
                }
                disabled={controlsDisabled || cropping}
                onClick={() => onMirror(axis)}
                className="btn btn--secondary btn--compact"
              >
                <MirrorIcon upsideDown={axis === 'vertical'} className="h-4 w-4" />
                {axis === 'horizontal' ? t('Mirror') : t('Flip')}
              </button>
            ))}
          </div>
        ) : null}
        {film ? <FindFrameButton /> : null}
      </QuickFixGroup>

      {onApplyLook ? (
        <QuickFixGroup
          name="Looks"
          title={t('Looks')}
          subtitle={t('Styles for all your photos')}
          wholePhotoOnly
        >
          <LooksTool
            state={quickFixState && wholeState}
            disabled={controlsDisabled}
            photo={photo}
            onApply={onApplyLook}
            onSlide={updateWholeState}
            sliderEvents={sliderEvents}
          />
        </QuickFixGroup>
      ) : null}

      <LevelsTool
        state={displayedState.levels}
        onChange={(updater) =>
          updateLiveState((prev) => ({ ...prev, levels: updater(prev.levels) }))
        }
        disabled={controlsDisabled}
        sliderEvents={sliderEvents}
        local={cropping ? undefined : local}
      />

      <QuickFixCurves
        state={displayedState.curves}
        onChange={(updater) =>
          updateLiveState((prev) => ({
            ...prev,
            curves: updater(prev.curves),
          }))
        }
        disabled={controlsDisabled}
        sliderEvents={sliderEvents}
        local={cropping ? undefined : local}
      />

      <QuickFixHSL
        state={displayedState.hsl}
        onChange={(updater) =>
          updateLiveState((prev) => ({
            ...prev,
            hsl: updater(prev.hsl),
          }))
        }
        disabled={controlsDisabled}
        sliderEvents={sliderEvents}
      />

      <PointColorTool
        state={displayedState.pointColors}
        onChange={(updater) =>
          updateLiveState((prev) => ({ ...prev, pointColors: updater(prev.pointColors) }))
        }
        disabled={controlsDisabled}
        sliderEvents={sliderEvents}
        local={cropping ? undefined : local}
      />

      <ColorGradingTool
        state={displayedState.colorGrading}
        onChange={(updater) =>
          updateLiveState((prev) => ({ ...prev, colorGrading: updater(prev.colorGrading) }))
        }
        disabled={controlsDisabled}
        sliderEvents={sliderEvents}
      />

      <QuickFixSplitToning
        state={displayedState.splitToning}
        onChange={(updater) =>
          updateLiveState((prev) => ({
            ...prev,
            splitToning: updater(prev.splitToning),
          }))
        }
        disabled={controlsDisabled}
        sliderEvents={sliderEvents}
      />

      <QuickFixGroup
        name="Lookup Table"
        title={t('Lookup Table')}
        subtitle={quickFix.lut?.name ?? t('Colors from a .cube file')}
        wholePhotoOnly
      >
        <TableTool
          state={wholeState}
          photo={photo}
          disabled={controlsDisabled}
          onChange={(lut) => handleQuickFixValueChange((prev) => ({ ...prev, lut }))}
          onSlide={updateWholeState}
          sliderEvents={sliderEvents}
        />
      </QuickFixGroup>

      <QuickFixGroup name="Detail & Denoise" title={t('Detail & Denoise')}>
        <div className="space-y-4">
          <SliderControl
            label={t('Sharpness')}
            value={displayedState.detail.sharpenAmount}
            min={0}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                detail: { ...prev.detail, sharpenAmount: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Sharpen Radius')}
            value={displayedState.detail.sharpenRadius}
            min={0.1}
            max={3.0}
            initial={1}
            steps={29}
            format={(value) => `${fixed(value, 1)} px`}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                detail: { ...prev.detail, sharpenRadius: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Sharpen only edges')}
            value={displayedState.detail.sharpenMasking}
            min={0}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                detail: { ...prev.detail, sharpenMasking: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Texture')}
            value={displayedState.detail.texture}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                detail: { ...prev.detail, texture: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Clarity')}
            value={displayedState.detail.clarity}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                detail: { ...prev.detail, clarity: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Dehaze')}
            value={displayedState.detail.dehaze}
            min={0}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                detail: { ...prev.detail, dehaze: value },
              }))
            }
            {...sliderEvents}
          />
          {onLayer ? (
            <p className="text-caption text-text-muted">
              {t('Noise and color fringes are only for the whole photo.')}
            </p>
          ) : (
            <>
              <div className="border-t border-[var(--border,#EDE1C6)] pt-2" />
              <h4 className="text-xs font-medium text-[var(--text,#1F1E1B)]">{t('Denoise')}</h4>
              <SliderControl
                label={t('Luminance')}
                value={displayedState.detail.denoiseLuminance}
                min={0}
                max={1}
                disabled={controlsDisabled}
                onChange={(value) =>
                  updateLiveState((prev) => ({
                    ...prev,
                    detail: { ...prev.detail, denoiseLuminance: value },
                  }))
                }
                {...sliderEvents}
              />
              <SliderControl
                label={t('Color')}
                value={displayedState.detail.denoiseColor}
                min={0}
                max={1}
                disabled={controlsDisabled}
                onChange={(value) =>
                  updateLiveState((prev) => ({
                    ...prev,
                    detail: { ...prev.detail, denoiseColor: value },
                  }))
                }
                {...sliderEvents}
              />
              <div className="border-t border-[var(--border,#EDE1C6)] pt-2" />
              <h4 className="text-xs font-medium text-[var(--text,#1F1E1B)]">
                {t('Color fringes at edges')}
              </h4>
              <SliderControl
                label={t('Purple')}
                value={displayedState.detail.defringePurple}
                min={0}
                max={1}
                disabled={controlsDisabled}
                onChange={(value) =>
                  updateLiveState((prev) => ({
                    ...prev,
                    detail: { ...prev.detail, defringePurple: value },
                  }))
                }
                {...sliderEvents}
              />
              <SliderControl
                label={t('Green')}
                value={displayedState.detail.defringeGreen}
                min={0}
                max={1}
                disabled={controlsDisabled}
                onChange={(value) =>
                  updateLiveState((prev) => ({
                    ...prev,
                    detail: { ...prev.detail, defringeGreen: value },
                  }))
                }
                {...sliderEvents}
              />
            </>
          )}
        </div>
      </QuickFixGroup>

      {compact && layersTool ? (
        <QuickFixGroup name="Layers" title={t('Layers')}>
          {layersTool}
        </QuickFixGroup>
      ) : null}

      {local ? (
        <QuickFixGroup name="Retouch" title={t('Retouch')} wholePhotoOnly>
          <RetouchTool
            state={wholeState}
            local={local}
            disabled={controlsDisabled || cropping}
            onSlide={updateWholeState}
            sliderEvents={sliderEvents}
            onReset={() => onPhotoGroupReset('retouch')}
          />
        </QuickFixGroup>
      ) : null}

      {versions ? (
        <QuickFixGroup
          name="Versions"
          title={t('Versions')}
          subtitle={t('Saved states of this photo')}
          wholePhotoOnly
        >
          <VersionsTool
            key={versions.photoId}
            {...versions}
            state={quickFixState}
            disabled={controlsDisabled}
          />
        </QuickFixGroup>
      ) : null}

      <QuickFixGroup name="Grain" title={t('Grain')} wholePhotoOnly>
        <div className="space-y-4">
          <SliderControl
            label={t('Amount')}
            value={displayedState.grain.amount}
            min={0}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                grain: { ...prev.grain, amount: value },
              }))
            }
            {...sliderEvents}
          />
          <SegmentedChoice
            label={t('Size')}
            labelled
            name="grain-size"
            options={[
              { value: 'fine', label: t('Fine') },
              { value: 'medium', label: t('Medium') },
              { value: 'coarse', label: t('Coarse') },
            ]}
            value={quickFix.grain.size}
            disabled={controlsDisabled}
            onChange={(size) =>
              handleQuickFixValueChange((prev) => ({ ...prev, grain: { ...prev.grain, size } }))
            }
          />
        </div>
      </QuickFixGroup>

      <QuickFixGroup name="Vignette" title={t('Vignette')} wholePhotoOnly>
        <div className="space-y-4">
          <SliderControl
            label={t('Amount')}
            value={displayedState.vignette.amount}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                vignette: { ...prev.vignette, amount: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Midpoint')}
            value={displayedState.vignette.midpoint}
            min={0}
            max={1}
            initial={0.5}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                vignette: { ...prev.vignette, midpoint: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Roundness')}
            value={displayedState.vignette.roundness}
            min={-1}
            max={1}
            // Zero for the unedited photo, although the renderer counts from another place.
            center={0.5}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                vignette: { ...prev.vignette, roundness: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Feather')}
            value={displayedState.vignette.feather}
            min={0}
            max={1}
            initial={0.5}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                vignette: { ...prev.vignette, feather: value },
              }))
            }
            {...sliderEvents}
          />
        </div>
      </QuickFixGroup>

      <QuickFixGroup name="Geometry" title={t('Geometry')} wholePhotoOnly>
        <div className="space-y-4">
          {local && photoRatio ? (
            <GuidesTool local={local} ratio={photoRatio} disabled={controlsDisabled || cropping} />
          ) : null}
          <SliderControl
            label={t('Vertical')}
            value={displayedState.geometry.vertical}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                geometry: { ...prev.geometry, vertical: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Horizontal')}
            value={displayedState.geometry.horizontal}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                geometry: { ...prev.geometry, horizontal: value },
              }))
            }
            {...sliderEvents}
          />
          <div className="border-t border-[var(--border,#EDE1C6)] pt-2" />
          <h4 className="text-xs font-medium text-[var(--text,#1F1E1B)]">{t('Distortion')}</h4>
          <SliderControl
            label={t('Lens distortion')}
            value={displayedState.geometry.distortionK1}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                geometry: { ...prev.geometry, distortionK1: value },
              }))
            }
            {...sliderEvents}
          />
          <SliderControl
            label={t('Fine correction')}
            value={displayedState.geometry.distortionK2}
            min={-1}
            max={1}
            disabled={controlsDisabled}
            onChange={(value) =>
              updateLiveState((prev) => ({
                ...prev,
                geometry: { ...prev.geometry, distortionK2: value },
              }))
            }
            {...sliderEvents}
          />
        </div>
      </QuickFixGroup>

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
      tabs={tabs.map(({ value, label }) => ({
        value,
        // The layers are not in it on a wide screen, so it has only one tool.
        label: value === 'local' && !compact ? t('Retouch') : label,
        changed: changedTools.some((changed) => changed.tab === value && offered.includes(changed)),
      }))}
      value={tab}
      onChange={changeTab}
      wrap={!compact}
    />
  )
  const withContext = (children: React.ReactNode) => (
    <ToolActionsContext.Provider value={actionsOf}>
      <ChangedGroupsContext.Provider value={changedTitles}>
        <OnLayerContext.Provider value={onLayer}>
          <ShownGroupsContext.Provider value={tools.map(({ title }) => title)}>
            {children}
          </ShownGroupsContext.Provider>
        </OnLayerContext.Provider>
      </ChangedGroupsContext.Provider>
    </ToolActionsContext.Provider>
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
          onPaste={onPasteEdits}
          reset={{
            label: resetLabel,
            hint: resetHint,
            onReset: canResetAll ? onQuickFixGlobalReset : undefined,
          }}
          busy={previewBusy}
        />
        {histogram}
        {layersTool && !disableMessage ? (
          // It stays in sight, so that nobody changes the whole photo by mistake.
          <div className="max-h-[60%] flex-shrink-0 overflow-y-auto border-b border-border-strong bg-surface-subtle px-4 py-2">
            {layersTool}
          </div>
        ) : null}
        <div className="flex-shrink-0 px-3 py-2">{tabBar}</div>
        {panel}
      </div>
    )

  return withContext(
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-shrink-0 items-center gap-1">
        <div className="min-w-0 flex-1">{tabBar}</div>
        {historyButtons}
      </div>
      {tools.length > 1 ? (
        <div
          role="group"
          aria-label={t('Tools')}
          className="flex flex-shrink-0 gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]"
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
      <ActiveGroupContext.Provider value={tool}>{panel}</ActiveGroupContext.Provider>
    </div>
  )
}

export const QuickFixPanel = memo(QuickFixPanelComponent)
