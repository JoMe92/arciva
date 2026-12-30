import type { NavigateFunction } from 'react-router-dom'
import { t } from '../../shared/i18n'
import { feedbackActive } from '../galleries/ClientFeedbackFilters'
import { FolderIcon } from '../workspace/components/icons'
import { isUnknown } from './lightPhotos'
import type { HubFilterState, HubTile } from './types'
import { hasProjectEdits } from './utils'

/** One destination for the link below the photo and both photo menus. */
export function projectVersions(
  { primary, secondary }: HubTile,
  navigate: NavigateFunction,
  feedback?: HubFilterState['feedback']
) {
  const { project: comparison, mine, ...criteria } = feedback ?? {}
  // The library shows the JPEG. A project with both files shows the RAW.
  const seen = new Set<string>()
  const versions = []
  for (const photo of [secondary, primary]) {
    if (!photo || isUnknown(photo)) continue
    for (const project of photo.projects ?? []) {
      const { project_id, title } = project
      if (seen.has(project_id)) continue
      seen.add(project_id)
      const to = `/projects/${project_id}`
      // Client feedback follows the file. Personal stars belong to one project.
      const filter = project_id === comparison ? { ...criteria, mine } : criteria
      const state = {
        photo: photo.asset_id,
        ...(feedbackActive(filter) && { feedback: filter }),
      }
      versions.push({
        key: project_id,
        title,
        to,
        state,
        label: t('Open in {title}', { title }),
        hint: hasProjectEdits(project) ? t('Edited') : undefined,
        icon: <FolderIcon className="h-5 w-5" />,
        more: true,
        separated: seen.size === 1,
        onSelect: () => navigate(to, { state }),
      })
    }
  }
  return versions
}
