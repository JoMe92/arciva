import { createContext, useContext } from 'react'
import type { QuickFixAction } from '../autoActions'
import type { CropDraft, MirrorAxis } from '../cropUtils'
import type { LocalEdits } from '../layers/useLocalEdits'
import type { Look } from '../lookSteps'
import type { QuickFixGroupKey, QuickFixState } from '../quickFixState'
import type { LineTool } from '../perspective/useLineTool'
import type { ProfilePhoto } from './ProfileTool'
import type { SliderEvents } from './QuickFixSlider'
import type { VersionsOf } from './VersionsTool'

export type CropInPanel = {
  draft: CropDraft
  /** Also starts to crop. */
  onChange: (draft: CropDraft) => void
  onCancel: () => void
  onDone: () => void
}

type Updater = (prev: QuickFixState) => QuickFixState

/** What the tools of the edit panel share. */
export type EditPanel = {
  /** One tool at a time, on a phone. */
  compact: boolean
  /** The edits to show, also while a slider moves. With a chosen layer, its values. */
  state: QuickFixState
  /** The same, but always those of the photo. */
  whole: QuickFixState
  /** The edits of the photo without what a slider changes right now. */
  saved: QuickFixState
  /** Those that came from the photo. Null as long as there are none to work with. */
  stored: QuickFixState | null
  disabled: boolean
  cropping: boolean
  /** The sliders act on a layer and not on the photo. */
  onLayer: boolean
  photo: ProfilePhoto | null
  /** Whether to offer the development of film. */
  hasFilm: boolean
  /** Turns on the tools for scans of film. Undefined if they are on or cannot be changed. */
  onUseAnalogTools?: () => void
  local?: LocalEdits
  versions?: VersionsOf
  /** For everything that is dragged: a drag is one step to undo. */
  sliderEvents: SliderEvents
  /** While a slider moves. Changes the chosen layer, or the photo. */
  slide: (updater: Updater) => void
  /** The same, but always for the photo. */
  slideWhole: (updater: Updater) => void
  /** Changes the photo at once, as one step to undo. */
  change: (updater: Updater, description?: string) => void
  /** Undefined on a layer. */
  onAuto?: (action: QuickFixAction) => void
  /** Ratio, frame and angle, also before the frame is on the photo. */
  crop?: CropInPanel
  /** Lines that straighten the photo. Undefined if the renderer cannot do this. */
  lines?: LineTool
  /** Width / height of the whole photo. */
  photoRatio?: number
  onTurn?: (quarters: 1 | 3) => void
  onMirror?: (axis: MirrorAxis) => void
  onApplyLook?: (look: Look | null) => void
  onNotify?: (message: string) => void
  onUseChart?: () => void
  /** Resets a group of the photo. */
  onResetGroup: (group: QuickFixGroupKey) => void
}

export const EditPanelContext = createContext<EditPanel | null>(null)

export function useEditPanel(): EditPanel {
  const panel = useContext(EditPanelContext)
  if (!panel) throw new Error('The tools for editing need the edit panel around them')
  return panel
}

/** The groups that are a set of named values. */
type ValueGroup = 'exposure' | 'color' | 'detail' | 'grain' | 'vignette'

/** For a tool with a slider for each value of its group. */
export function useEditGroup<K extends ValueGroup>(group: K) {
  const { state, disabled, sliderEvents, slide } = useEditPanel()
  return {
    state: state[group],
    set: (values: Partial<QuickFixState[K]>) =>
      slide((prev) => ({ ...prev, [group]: { ...prev[group], ...values } })),
    /** What all of its sliders have. */
    common: { disabled, ...sliderEvents },
  }
}

/** For a tool that gets its group as props. */
export function useToolProps<K extends QuickFixGroupKey>(group: K) {
  const { state, disabled, sliderEvents, slide } = useEditPanel()
  return {
    state: state[group],
    onChange: (updater: (prev: QuickFixState[K]) => QuickFixState[K]) =>
      slide((prev) => ({ ...prev, [group]: updater(prev[group]) })),
    disabled,
    sliderEvents,
  }
}
