import type { ActiveFilter } from '../../components/ActiveFilters'
import { sourceLabelOf } from '../../components/SourceSelect'
import { ratingLabel } from '../../shared/ratingLabel'
import type { WorkspaceFilterControls } from './types'
import { t } from '../../shared/i18n'
import { colorName } from '../../shared/colorName'
import { feedbackChips } from '../galleries/ClientFeedbackFilters'

/** The filters of a project that differ from what it shows at first. */
export function activeFilters(controls: WorkspaceFilterControls): ActiveFilter[] {
  const { finder } = controls
  const search = finder.search.trim()
  const active: ActiveFilter[] = []
  const add = (label: string, onRemove: () => void) => active.push({ label, onRemove })
  if (search) add(t('“{search}”', { search }), () => finder.setSearch(''))
  if (controls.dateFilterActive)
    add(controls.selectedDateLabel ?? t('Date'), controls.clearDateFilter)
  if (controls.minStars) add(ratingLabel(controls.minStars), () => controls.setMinStars(0))
  if (controls.filterColor !== 'Any')
    add(controls.filterColor === 'None' ? t('No color') : colorName(controls.filterColor), () =>
      controls.setFilterColor('Any')
    )
  if (!controls.showJPEG) add(t('Without JPEG'), () => controls.setShowJPEG(true))
  if (!controls.showRAW) add(t('Without RAW'), () => controls.setShowRAW(true))
  if (!controls.showVideos) add(t('Without videos'), () => controls.setShowVideos(true))
  if (!controls.showExports) add(t('Without exports'), () => controls.setShowExports(true))
  if (controls.source) add(sourceLabelOf(controls.source), () => controls.setSource(undefined))
  if (controls.onlyPicked) add(t('Picks only'), () => controls.setOnlyPicked(false))
  const { clients } = controls
  if (clients) active.push(...feedbackChips(clients.filter, clients.change, clients.galleries))
  if (!controls.hideRejected) add(t('With rejects'), () => controls.setHideRejected(true))
  if (finder.camera) add(finder.camera, () => finder.setCamera(''))
  if (finder.lens) add(finder.lens, () => finder.setLens(''))
  return active
}
