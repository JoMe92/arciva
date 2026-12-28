import Popover from '../../../../components/Popover'
import { t } from '../../../../shared/i18n'
import { useEditPanel } from '../editContext'
import { ActiveGroupContext, QuickFixGroup, ShownGroupsContext } from '../QuickFixGroup'
import { VersionsTool } from '../VersionsTool'

function Versions() {
  const { stored, disabled, versions } = useEditPanel()
  if (!versions) return null
  return <VersionsTool key={versions.photoId} {...versions} state={stored} disabled={disabled} />
}

/** Beside "Reset all" above the tools. The photo stays in sight while one is chosen. */
export function VersionsButton() {
  const { versions } = useEditPanel()
  if (!versions) return null
  return (
    <Popover
      label={t('Versions')}
      name={t('Versions')}
      button={t('Versions')}
      className="btn btn--secondary btn--compact px-3"
    >
      {() => <Versions />}
    </Popover>
  )
}

/** The same on a phone, where "Reset all" is below the tools. It belongs to all parts. */
export function VersionsGroup() {
  const { versions } = useEditPanel()
  if (!versions) return null
  return (
    <ActiveGroupContext.Provider value={null}>
      <ShownGroupsContext.Provider value={null}>
        <QuickFixGroup name="Versions" title={t('Versions')}>
          <Versions />
        </QuickFixGroup>
      </ShownGroupsContext.Provider>
    </ActiveGroupContext.Provider>
  )
}
