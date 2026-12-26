import MirrorIcon from '../../../components/MirrorIcon'
import TurnIcon from '../../../components/TurnIcon'
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActiveGroupContext, ChangedGroupsContext, QuickFixGroup } from './QuickFixGroup'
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
  LAYER_GROUPS,
  resetQuickFixGroup,
  unfocusLayer,
} from '../quickFixState'
import { formatSigned, SliderControl } from './QuickFixSlider'
import { QuickFixHSL } from './QuickFixHSL'
import { QuickFixCurves } from './QuickFixCurves'
import { QuickFixSplitToning } from './QuickFixSplitToning'
import { BlackWhiteTool, ColorGradingTool, LevelsTool, PointColorTool } from './ToneTools'
import { LayersTool } from './LayersTool'
import { LooksTool } from './LooksTool'
import { VersionsTool, type VersionsOf } from './VersionsTool'
import { ProfileTool, profileTitle, type ProfilePhoto } from './ProfileTool'
import { CalibrationTool, OwnFilms } from '../../color/CalibrationTool'
import { TableTool } from '../../color/TableTool'
import { RetouchTool } from './RetouchTool'
import type { LocalEdits } from '../layers/useLocalEdits'
import type { QuickFixAction } from '../autoActions'
import type { MirrorAxis } from '../cropUtils'
import { t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

/**
 * Tools in the bar on phones, in the order of the panel: first what most photos need. The
 * titles are those of the groups.
 */
const TOOLS: { group: QuickFixGroupKey | null; title: string; label: string }[] = [
  { group: 'exposure', title: t('Exposure'), label: t('Exposure') },
  { group: 'color', title: t('Color'), label: t('Color') },
  { group: 'crop', title: t('Crop & Align'), label: t('Crop') },
  { group: null, title: t('Looks'), label: t('Looks') },
  { group: 'profile', title: t('Profile'), label: t('Profile') },
  { group: 'levels', title: t('Levels'), label: t('Levels') },
  { group: 'curves', title: t('Curves'), label: t('Curves') },
  { group: 'hsl', title: 'HSL', label: 'HSL' },
  { group: 'pointColors', title: t('Point Color'), label: t('Point color') },
  { group: 'blackWhite', title: t('Black & White'), label: t('B&W') },
  { group: 'colorGrading', title: t('Color Grading'), label: t('Grading') },
  { group: 'splitToning', title: t('Split Toning'), label: t('Split tone') },
  { group: 'lut', title: t('Lookup Table'), label: 'LUT' },
  { group: 'detail', title: t('Detail & Denoise'), label: t('Detail') },
  { group: 'layers', title: t('Layers'), label: t('Layers') },
  { group: 'retouch', title: t('Retouch'), label: t('Retouch') },
  { group: 'grain', title: t('Grain'), label: t('Grain') },
  { group: 'vignette', title: t('Vignette'), label: t('Vignette') },
  { group: 'geometry', title: t('Geometry'), label: t('Geometry') },
  { group: null, title: t('Versions'), label: t('Versions') },
]
const isLayerTool = (group: QuickFixGroupKey | null) =>
  group === 'layers' || (LAYER_GROUPS as readonly (string | null)[]).includes(group)
/** The tool for profiles has the calibration as well. */
const isChanged = (state: QuickFixState, group: QuickFixGroupKey) =>
  !isQuickFixGroupDefault(state, group) ||
  (group === 'profile' && !isQuickFixGroupDefault(state, 'calibration'))
/** Kept while the panel is closed. */
let lastTool = t('Exposure')

type QuickFixPanelProps = {
  /** One tool at a time, chosen in a bar. For phones. */
  compact?: boolean
  hasSelection: boolean
  selectionCount: number
  /** The open photo. RAW photos have camera profiles. */
  photo?: ProfilePhoto | null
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
}

function UndoIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
    </svg>
  )
}

function QuickFixPanelComponent({
  compact = false,
  hasSelection,
  selectionCount,
  photo = null,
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
}: QuickFixPanelProps) {
  const quickFix = useMemo(() => quickFixState ?? createDefaultQuickFixState(), [quickFixState])
  const [liveState, setLiveState] = useState<QuickFixState | null>(null)
  const liveStateRef = useRef<QuickFixState | null>(null)
  const firstControlRef = useRef<HTMLButtonElement | null>(null)
  const [chosenTool, setTool] = useState(lastTool)
  const hasProfiles = photo?.type === 'RAW'
  // The tool stays chosen for the next RAW photo.
  const layerId = local?.layer?.id ?? null
  // The sliders act on the chosen layer. What concerns the whole photo is not offered then.
  const onLayer = layerId !== null
  const offered = TOOLS.some(
    ({ title, group }) =>
      title === chosenTool &&
      (group !== 'profile' || hasProfiles) &&
      (title !== t('Versions') || versions) &&
      (local || (group !== 'layers' && group !== 'retouch')) &&
      (!onLayer || isLayerTool(group))
  )
  const tool = offered ? chosenTool : t('Exposure')
  const onAuto = onLayer ? undefined : onAutoPhoto
  const chooseTool = (title: string, button: HTMLElement) => {
    setTool(title)
    button.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }

  useEffect(() => {
    lastTool = chosenTool
  }, [chosenTool])

  useEffect(() => {
    // Focus the first control when the panel mounts
    if (firstControlRef.current) {
      firstControlRef.current.focus({ preventScroll: true })
    }
  }, [])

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

  const onQuickFixGroupReset = (group: QuickFixGroupKey) => {
    if (!onLayer) return onPhotoGroupReset(group)
    handleQuickFixValueChange((prev) =>
      unfocusLayer(prev, layerId, resetQuickFixGroup(focusLayer(prev, layerId), group))
    )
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
      commitLiveState(activePointerRef.current === null)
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
    // The red of the mask would hide what the slider does.
    if (local?.showMask) local.setShowMask(false)
    updateWholeState((prev) => unfocusLayer(prev, layerId, updater(focusLayer(prev, layerId))))
  }

  const handleSliderPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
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
    (event?: React.PointerEvent<HTMLElement>) => {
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
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => releasePointer(event),
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => releasePointer(event),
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
    onUndo || onRedo ? (
      <div
        className={`flex items-center gap-1 ${compact ? 'border-l border-[var(--border,#EDE1C6)] pl-1' : selectionCount > 1 ? 'border-l border-[var(--border,#EDE1C6)] pl-2' : 'w-full justify-end'}`}
      >
        {onUndo ? (
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label={t('Undo')}
            title={t('Undo (Ctrl+Z)')}
            className="inline-flex h-8 w-8 min-w-11 items-center justify-center rounded-full hover:bg-[var(--surface-muted,#F3EBDD)] disabled:opacity-40"
          >
            <UndoIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
        {onRedo ? (
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label={t('Redo')}
            title={t('Redo (Ctrl+Shift+Z)')}
            className="inline-flex h-8 w-8 min-w-11 items-center justify-center rounded-full hover:bg-[var(--surface-muted,#F3EBDD)] disabled:opacity-40"
          >
            <UndoIcon className="h-5 w-5 -scale-x-100" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    ) : null

  const panel = (
    <div
      className={`flex flex-1 min-h-0 flex-col overflow-y-auto overflow-x-hidden ${
        compact ? 'gap-3 px-1 py-3' : ''
      }`}
    >
      {disableMessage ? (
        <div className="px-4 py-3 text-xs text-[var(--text-muted,#6B645B)]">{disableMessage}</div>
      ) : null}

      {!disableMessage && (selectionCount > 1 || (!compact && historyButtons)) ? (
        <div className={compact ? 'px-1' : 'px-4 py-1'}>
          <div className="flex items-center justify-between gap-2">
            {selectionCount > 1 ? (
              <div className="min-w-0 flex-1">
                {onApplyToSelectionChange ? (
                  <label className="flex min-h-9 items-center justify-between gap-2 text-xs font-medium text-text pointer-coarse:min-h-11">
                    {t('Edit all {selectionCount} selected photos', { selectionCount })}
                    <input
                      type="checkbox"
                      role="switch"
                      className="switch"
                      checked={applyToSelection}
                      onChange={(e) => onApplyToSelectionChange(e.target.checked)}
                    />
                  </label>
                ) : null}
                <p role="status" className="text-caption text-text-muted">
                  {editedCount > 1
                    ? t('Changes apply to {editedCount} photos.', { editedCount })
                    : t('Changes apply only to the open photo.')}
                </p>
              </div>
            ) : (
              // In a place of its own, so that the sliders do not move.
              <span role="status" className="text-xs text-[var(--text-muted,#6B645B)]">
                {previewBusy ? t('Updating the photo…') : ''}
              </span>
            )}

            {compact ? null : historyButtons}
          </div>
        </div>
      ) : null}

      {onLayer ? (
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border,#EDE1C6)] bg-[var(--sand-100,#F3EBDD)] px-4 py-1 text-xs text-[var(--text,#1F1E1B)]">
          <span className="min-w-0 truncate">
            {t('Editing')} <strong>{local?.layer?.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => local?.selectLayer(null)}
            className="touch-compact h-8 flex-shrink-0 rounded px-2 font-semibold underline underline-offset-2"
          >
            {t('Whole photo')}
          </button>
        </div>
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
            min={-2}
            max={2}
            steps={80}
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
          <SliderControl
            label={t('Brightness')}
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
          <div className="flex justify-end">
            <button
              type="button"
              className="text-xs font-medium text-[var(--text,#1F1E1B)] underline-offset-2 hover:underline disabled:opacity-60"
              onClick={() => onQuickFixGroupReset('exposure')}
              disabled={controlsDisabled}
            >
              {t('Reset exposure')}
            </button>
          </div>
        </div>
      </QuickFixGroup>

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
          <div className="flex justify-end">
            <button
              type="button"
              className="text-xs font-medium text-[var(--text,#1F1E1B)] underline-offset-2 hover:underline disabled:opacity-60"
              onClick={() => onQuickFixGroupReset('color')}
              disabled={controlsDisabled}
            >
              {t('Reset color')}
            </button>
          </div>
        </div>
      </QuickFixGroup>

      {onLayer ? null : (
        <QuickFixGroup name="Crop & Align" title={t('Crop & Align')}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              ref={firstControlRef}
              disabled={controlsDisabled || cropping}
              onClick={onStartCrop}
              className="btn btn--secondary btn--compact flex-1"
            >
              {cropped ? t('Change crop') : t('Crop photo')}
            </button>
            {cropped ? (
              <button
                type="button"
                disabled={controlsDisabled || cropping}
                onClick={() => onQuickFixGroupReset('crop')}
                className="btn btn--secondary btn--compact"
              >
                {t('Reset')}
              </button>
            ) : onAuto ? (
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
        </QuickFixGroup>
      )}

      {onApplyLook && !onLayer ? (
        <QuickFixGroup name="Looks" title={t('Looks')}>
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

      {hasProfiles && !onLayer ? (
        <QuickFixGroup
          name="Profile"
          title={t('Profile')}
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

      <LevelsTool
        state={displayedState.levels}
        onChange={(updater) =>
          updateLiveState((prev) => ({ ...prev, levels: updater(prev.levels) }))
        }
        disabled={controlsDisabled}
        onReset={() => onQuickFixGroupReset('levels')}
        sliderEvents={sliderEvents}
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
        onReset={() => onQuickFixGroupReset('curves')}
        sliderEvents={sliderEvents}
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
        onReset={() => onQuickFixGroupReset('hsl')}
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

      <BlackWhiteTool
        state={displayedState.blackWhite}
        onChange={(updater) =>
          updateLiveState((prev) => ({ ...prev, blackWhite: updater(prev.blackWhite) }))
        }
        disabled={controlsDisabled}
        onReset={() => onQuickFixGroupReset('blackWhite')}
        sliderEvents={sliderEvents}
      />

      <ColorGradingTool
        state={displayedState.colorGrading}
        onChange={(updater) =>
          updateLiveState((prev) => ({ ...prev, colorGrading: updater(prev.colorGrading) }))
        }
        disabled={controlsDisabled}
        onReset={() => onQuickFixGroupReset('colorGrading')}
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
        onReset={() => onQuickFixGroupReset('splitToning')}
        sliderEvents={sliderEvents}
      />

      {onLayer ? null : (
        <QuickFixGroup name="Lookup Table" title={t('Lookup Table')} subtitle={quickFix.lut?.name}>
          <TableTool
            state={wholeState}
            photo={photo}
            disabled={controlsDisabled}
            onChange={(lut) => handleQuickFixValueChange((prev) => ({ ...prev, lut }))}
            onSlide={updateWholeState}
            sliderEvents={sliderEvents}
          />
        </QuickFixGroup>
      )}

      <QuickFixGroup
        name={onLayer ? 'Detail' : 'Detail & Denoise'}
        title={onLayer ? t('Detail') : t('Detail & Denoise')}
      >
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
            min={0}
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
          {onLayer ? null : (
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

          <div className="flex justify-end">
            <button
              type="button"
              className="text-xs font-medium text-[var(--text,#1F1E1B)] underline-offset-2 hover:underline disabled:opacity-60"
              onClick={() => onQuickFixGroupReset('detail' as QuickFixGroupKey)}
              disabled={controlsDisabled}
            >
              {t('Reset detail')}
            </button>
          </div>
        </div>
      </QuickFixGroup>

      {local ? (
        <QuickFixGroup name="Layers" title={t('Layers')}>
          <LayersTool
            state={wholeState}
            local={local}
            disabled={controlsDisabled || cropping}
            onSlide={updateWholeState}
            sliderEvents={sliderEvents}
          />
        </QuickFixGroup>
      ) : null}

      {local && !onLayer ? (
        <QuickFixGroup name="Retouch" title={t('Retouch')}>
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

      {versions && !onLayer ? (
        <QuickFixGroup name="Versions" title={t('Versions')}>
          <VersionsTool
            key={versions.photoId}
            {...versions}
            state={quickFixState}
            disabled={controlsDisabled}
          />
        </QuickFixGroup>
      ) : null}

      {onLayer ? null : (
        <>
          <QuickFixGroup name="Grain" title={t('Grain')}>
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
              <div className="space-y-2">
                <span className="text-xs font-medium text-[var(--text,#1F1E1B)]">{t('Size')}</span>
                <div className="grid grid-cols-3 gap-2">
                  {(['fine', 'medium', 'coarse'] as const).map((size) => {
                    const selected = quickFix.grain.size === size
                    const label = size[0].toUpperCase() + size.slice(1)
                    return (
                      <button
                        key={size}
                        type="button"
                        disabled={controlsDisabled}
                        aria-pressed={selected}
                        onClick={() =>
                          handleQuickFixValueChange((prev) => ({
                            ...prev,
                            grain: { ...prev.grain, size },
                          }))
                        }
                        className={`btn btn--secondary btn--compact min-w-0 px-2 ${selected ? 'border-text bg-surface-muted' : ''}`}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  className="text-xs font-medium text-[var(--text,#1F1E1B)] underline-offset-2 hover:underline disabled:opacity-60"
                  onClick={() => onQuickFixGroupReset('grain')}
                  disabled={controlsDisabled}
                >
                  {t('Reset grain')}
                </button>
              </div>
            </div>
          </QuickFixGroup>

          <QuickFixGroup name="Vignette" title={t('Vignette')}>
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
                initial={0.5}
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
              <div className="flex justify-end">
                <button
                  type="button"
                  className="text-xs font-medium text-[var(--text,#1F1E1B)] underline-offset-2 hover:underline disabled:opacity-60"
                  onClick={() => onQuickFixGroupReset('vignette')}
                  disabled={controlsDisabled}
                >
                  {t('Reset vignette')}
                </button>
              </div>
            </div>
          </QuickFixGroup>

          <QuickFixGroup name="Geometry" title={t('Geometry')}>
            <div className="space-y-4">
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

              <div className="flex justify-end">
                <button
                  type="button"
                  className="text-xs font-medium text-[var(--text,#1F1E1B)] underline-offset-2 hover:underline disabled:opacity-60"
                  onClick={() => onQuickFixGroupReset('geometry')}
                  disabled={controlsDisabled}
                >
                  {t('Reset geometry')}
                </button>
              </div>
            </div>
          </QuickFixGroup>

          <div className="px-4 py-3 text-xs text-[var(--text-muted,#6B645B)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {editedCount > 1
                  ? hasAdjustments
                    ? t('Removes all edits of {editedCount} photos, with their crops.', {
                        editedCount,
                      })
                    : t('These photos have no edits.')
                  : hasAdjustments
                    ? t('Reset removes all edits of this photo.')
                    : t('This photo has no edits.')}
              </span>
              <button
                type="button"
                onClick={onQuickFixGlobalReset}
                disabled={controlsDisabled || !hasAdjustments}
                className="btn btn--secondary btn--compact"
              >
                {editedCount > 1
                  ? t('Reset {editedCount} photos', { editedCount })
                  : t('Reset all')}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )

  const changedTitles = TOOLS.filter(
    ({ group }) => group && quickFixState && isChanged(displayedState, group)
  ).map(({ title }) => (onLayer && title === t('Detail & Denoise') ? t('Detail') : title))

  if (!compact)
    return (
      <ChangedGroupsContext.Provider value={changedTitles}>{panel}</ChangedGroupsContext.Provider>
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-shrink-0 items-center border-b border-[var(--border,#EDE1C6)] pb-1">
        <div
          role="group"
          aria-label={t('Tools')}
          className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]"
        >
          {TOOLS.map(({ group, title, label }) => {
            if (title === t('Looks') && !onApplyLook) return null
            if (title === t('Versions') && !versions) return null
            if (group === 'profile' && !hasProfiles) return null
            if (!local && (group === 'layers' || group === 'retouch')) return null
            if (onLayer && !isLayerTool(group)) return null
            const changed = group && quickFixState ? isChanged(displayedState, group) : false
            return (
              <button
                key={title}
                type="button"
                aria-pressed={tool === title}
                onClick={(event) => chooseTool(title, event.currentTarget)}
                className={`relative h-11 flex-shrink-0 rounded-full px-3 text-[13px] font-semibold ${
                  tool === title
                    ? 'bg-[var(--sand-100,#F3EBDD)] text-[var(--text,#1F1E1B)]'
                    : 'text-[var(--text-muted,#6B645B)]'
                }`}
              >
                {label}
                {changed ? (
                  <span
                    role="img"
                    aria-label={t('changed')}
                    className="absolute right-1 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--primary,#A56A4A)]"
                  />
                ) : null}
              </button>
            )
          })}
        </div>
        {historyButtons}
      </div>
      <ActiveGroupContext.Provider
        value={onLayer && tool === t('Detail & Denoise') ? t('Detail') : tool}
      >
        {panel}
      </ActiveGroupContext.Provider>
    </div>
  )
}

export const QuickFixPanel = memo(QuickFixPanelComponent)
