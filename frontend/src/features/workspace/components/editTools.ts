import {
  LAYER_GROUPS,
  isQuickFixGroupDefault,
  type QuickFixGroupKey,
  type QuickFixState,
} from '../quickFixState'
import { t } from '../../../shared/i18n'

export type ToolTab = 'light' | 'color' | 'crop' | 'detail' | 'looks' | 'local'

export type EditTool = {
  tab: ToolTab
  group: QuickFixGroupKey | null
  /** The title of the group. */
  title: string
  /** In the bar of a phone. */
  label: string
  /** Only for a photo with colors, or only for one in black and white. */
  only?: 'color' | 'gray'
}

export const TOOL_TABS: { value: ToolTab; label: string }[] = [
  { value: 'light', label: t('Light', undefined, 'brightness') },
  { value: 'color', label: t('Color') },
  { value: 'crop', label: t('Crop') },
  { value: 'detail', label: t('Detail') },
  { value: 'looks', label: t('Looks') },
  { value: 'local', label: t('Local', undefined, 'parts of a photo') },
]

/**
 * All tools, in the same order on every device. The parts begin with what most photos need,
 * and in each of them the first tool is the most frequent one.
 */
export const TOOLS: EditTool[] = [
  // All others build on it. It is offered only to those who work with film.
  { tab: 'light', group: 'film', title: t('Film development'), label: t('Film') },
  { tab: 'light', group: 'exposure', title: t('Exposure'), label: t('Exposure') },
  { tab: 'light', group: 'levels', title: t('Levels'), label: t('Levels') },
  { tab: 'light', group: 'curves', title: t('Curves'), label: t('Curves') },
  { tab: 'color', group: 'color', title: t('Color'), label: t('Color'), only: 'color' },
  {
    tab: 'color',
    group: 'blackWhite',
    title: t('Black & White'),
    label: t('Mix', undefined, 'of colors'),
    only: 'gray',
  },
  { tab: 'color', group: 'profile', title: t('Profile'), label: t('Profile') },
  { tab: 'color', group: 'hsl', title: 'HSL', label: 'HSL', only: 'color' },
  {
    tab: 'color',
    group: 'pointColors',
    title: t('Point Color'),
    label: t('Point color'),
    only: 'color',
  },
  {
    tab: 'color',
    group: 'colorGrading',
    title: t('Color Grading'),
    label: t('Grading'),
    only: 'color',
  },
  { tab: 'color', group: 'colorGrading', title: t('Toning'), label: t('Toning'), only: 'gray' },
  { tab: 'color', group: 'splitToning', title: t('Split Toning'), label: t('Split tone') },
  { tab: 'crop', group: 'crop', title: t('Crop & Align'), label: t('Crop') },
  { tab: 'crop', group: 'geometry', title: t('Geometry'), label: t('Geometry') },
  { tab: 'detail', group: 'detail', title: t('Detail & Denoise'), label: t('Detail') },
  { tab: 'detail', group: 'grain', title: t('Grain'), label: t('Grain') },
  { tab: 'detail', group: 'vignette', title: t('Vignette'), label: t('Vignette') },
  { tab: 'looks', group: null, title: t('Looks'), label: t('Looks') },
  { tab: 'looks', group: 'lut', title: t('Lookup Table'), label: 'LUT' },
  { tab: 'looks', group: null, title: t('Versions'), label: t('Versions') },
  { tab: 'local', group: 'layers', title: t('Layers'), label: t('Layers') },
  { tab: 'local', group: 'retouch', title: t('Retouch'), label: t('Retouch') },
]

export const isLayerTool = (group: QuickFixGroupKey | null) =>
  group === 'layers' || (LAYER_GROUPS as readonly (string | null)[]).includes(group)

/** The tool for profiles has the calibration as well. */
export const groupsOf = (group: QuickFixGroupKey): QuickFixGroupKey[] =>
  group === 'profile' ? ['profile', 'calibration'] : [group]

export const isToolChanged = (state: QuickFixState, group: QuickFixGroupKey) =>
  groupsOf(group).some((key) => !isQuickFixGroupDefault(state, key))

/** What cannot be taken away from the photo while it is shown. */
export const NOT_HIDDEN: readonly QuickFixGroupKey[] = ['crop', 'layers']

/** Under which the device remembers the part. */
export const TAB_KEY = 'workspace-edit-tab'

type ChosenTools = Partial<Record<ToolTab, string>>
let chosenTools: ChosenTools = {}
/** The tool of each part that was used last on a phone, kept while the panel is closed. */
export const lastTools = () => chosenTools
export function rememberTool(tab: ToolTab, title: string) {
  chosenTools = { ...chosenTools, [tab]: title }
}
