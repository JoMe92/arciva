import type { NavigateFunction } from 'react-router-dom'
import { t } from '../../shared/i18n'
import { FolderIcon } from '../workspace/components/icons'
import { isUnknown } from './lightPhotos'
import type { HubTile } from './types'
import { hasProjectEdits } from './utils'

/** One destination for the link below the photo and both photo menus. */
export function projectVersions({ primary, secondary }: HubTile, navigate: NavigateFunction) {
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
      const state = { photo: photo.asset_id }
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
