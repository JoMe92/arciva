import { createContext, useContext } from 'react'
import type { QuickFixAction } from '../autoActions'
import type { CropDraft, MirrorAxis } from '../cropUtils'
import type { LocalEdits } from '../layers/useLocalEdits'
import type { Look } from '../lookSteps'
import type { LineTool } from '../perspective/useLineTool'
import { useShared, type Shared } from '../../../shared/hooks/useShared'
import { focusLayer, type QuickFixGroupKey, type QuickFixState } from '../quickFixState'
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
  /** The edits while a slider moves, or null. Read with `useWholeEdits` and `useEditGroup`. */
  live: Shared<QuickFixState | null>
  /** The layer that the sliders act on, or null for the photo. */
  layerId: string | null
  /** The edits of the photo without what a slider changes right now. */
  saved: QuickFixState
  /** Those that came from the photo. Null as long as there are none to work with. */
  stored: QuickFixState | null
  disabled: boolean
  cropping: boolean
  /** It would lose looks as a step, lines for the perspective, and grain like film. */
  serverIsOld: boolean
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

/**
 * What `select` reads from the edits of the photo, also while a slider moves. Only this draws
 * again then, and only if it is something else.
 */
export function useWholeEdits<Selected>(select: (whole: QuickFixState) => Selected): Selected {
  const { live, saved } = useEditPanel()
  return useShared(live, (draft) => select(draft ?? saved))
}

/** The values of a tool: those of the chosen layer, or of the photo. */
export function useShownGroup<K extends QuickFixGroupKey>(group: K): QuickFixState[K] {
  const { layerId } = useEditPanel()
  return useWholeEdits((whole) => focusLayer(whole, layerId)[group])
}

/** The groups that are a set of named values. */
type ValueGroup = 'exposure' | 'color' | 'detail' | 'grain' | 'vignette'

/** For a tool with a slider for each value of its group. */
export function useEditGroup<K extends ValueGroup>(group: K) {
  const { disabled, sliderEvents, slide } = useEditPanel()
  const state = useShownGroup(group)
  return {
    state,
    set: (values: Partial<QuickFixState[K]>) =>
      slide((prev) => ({ ...prev, [group]: { ...prev[group], ...values } })),
    /** What all of its sliders have. */
    common: { disabled, ...sliderEvents },
  }
}

/** For a tool that gets its group as props. */
export function useToolProps<K extends QuickFixGroupKey>(group: K) {
  const { disabled, sliderEvents, slide } = useEditPanel()
  const state = useShownGroup(group)
  return {
    state,
    onChange: (updater: (prev: QuickFixState[K]) => QuickFixState[K]) =>
      slide((prev) => ({ ...prev, [group]: updater(prev[group]) })),
    disabled,
    sliderEvents,
  }
}
