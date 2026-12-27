import { t } from '../../../../shared/i18n'
import { useEditPanel } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { VersionsTool } from '../VersionsTool'

export function VersionsGroup() {
  const { stored, disabled, versions } = useEditPanel()
  if (!versions) return null

  return (
    <QuickFixGroup name="Versions" title={t('Versions')} wholePhotoOnly>
      <VersionsTool key={versions.photoId} {...versions} state={stored} disabled={disabled} />
    </QuickFixGroup>
  )
}
