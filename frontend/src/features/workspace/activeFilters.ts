import type { ActiveFilter } from '../../components/ActiveFilters'
import { ratingLabel } from '../../shared/ratingLabel'
import type { WorkspaceFilterControls } from './types'

/** The filters of a project that differ from what it shows at first. */
export function activeFilters(controls: WorkspaceFilterControls): ActiveFilter[] {
  const { finder } = controls
  const search = finder.search.trim()
  const active: ActiveFilter[] = []
  const add = (label: string, onRemove: () => void) => active.push({ label, onRemove })
  if (search) add(`“${search}”`, () => finder.setSearch(''))
  if (controls.dateFilterActive) add(controls.selectedDayLabel ?? 'Date', controls.clearDateFilter)
  if (controls.minStars) add(ratingLabel(controls.minStars), () => controls.setMinStars(0))
  if (controls.filterColor !== 'Any')
    add(controls.filterColor === 'None' ? 'No color' : controls.filterColor, () =>
      controls.setFilterColor('Any')
    )
  if (!controls.showJPEG) add('Without JPEG', () => controls.setShowJPEG(true))
  if (!controls.showRAW) add('Without RAW', () => controls.setShowRAW(true))
  if (!controls.showVideos) add('Without videos', () => controls.setShowVideos(true))
  if (!controls.showExports) add('Without exports', () => controls.setShowExports(true))
  if (controls.onlyPicked) add('Picks only', () => controls.setOnlyPicked(false))
  if (!controls.hideRejected) add('With rejects', () => controls.setHideRejected(true))
  if (finder.camera) add(finder.camera, () => finder.setCamera(''))
  if (finder.lens) add(finder.lens, () => finder.setLens(''))
  return active
}
