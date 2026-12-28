import { LAYER_GROUPS, type QuickFixGroupKey } from '../quickFixState'
import { t } from '../../../shared/i18n'
import {
  ColorIcon,
  CropIcon,
  DetailIcon,
  DevelopIcon,
  LightIcon,
  LooksIcon,
} from '../../../shared/icons/EditPartIcons'
import { LayersIcon } from './maskIcons'

export type ToolTab = 'develop' | 'light' | 'color' | 'crop' | 'detail' | 'looks' | 'local'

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

/**
 * The parts in the order of the work: first what makes a photo out of the file, last what only
 * changes a place in it. Moving a line moves the part on every device.
 */
export const TOOL_TABS: { value: ToolTab; label: string; icon: typeof LightIcon }[] = [
  { value: 'develop', label: t('Develop'), icon: DevelopIcon },
  { value: 'light', label: t('Light', undefined, 'brightness'), icon: LightIcon },
  { value: 'color', label: t('Color'), icon: ColorIcon },
  { value: 'crop', label: t('Crop', undefined, 'part of the edits'), icon: CropIcon },
  { value: 'detail', label: t('Detail'), icon: DetailIcon },
  // Belongs after "Develop" as soon as a look no longer replaces the values of the other tools.
  { value: 'looks', label: t('Looks'), icon: LooksIcon },
  // Beside a photo, the layers are above the tools, and only retouching is left.
  { value: 'local', label: t('Layers'), icon: LayersIcon },
]

/**
 * What "Develop" offers depends on the photo, and is done from top to bottom. So a phone shows
 * all of it below each other instead of one tool at a time.
 */
export const isStacked = (tab: ToolTab) => tab === 'develop'

/** All tools, in the same order on every device. In each part, the most frequent one is first. */
export const TOOLS: EditTool[] = [
  // Offered only to those who work with film.
  { tab: 'develop', group: 'film', title: t('Film development'), label: t('Film') },
  { tab: 'develop', group: 'profile', title: t('Camera profile'), label: t('Profile') },
  { tab: 'develop', group: 'calibration', title: t('Calibration'), label: t('Calibration') },
  // The sentence for a photo that needs none of them.
  { tab: 'develop', group: null, title: t('Develop'), label: t('Develop') },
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
  { tab: 'local', group: 'layers', title: t('Layers'), label: t('Layers') },
  { tab: 'local', group: 'retouch', title: t('Retouch'), label: t('Retouch') },
]

export const isLayerTool = (group: QuickFixGroupKey | null) =>
  group === 'layers' || (LAYER_GROUPS as readonly (string | null)[]).includes(group)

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
