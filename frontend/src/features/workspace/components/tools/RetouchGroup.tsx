import { t } from '../../../../shared/i18n'
import { isRetouchTool } from '../../layers/dust'
import { useEditPanel, useWholeEdits } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { RetouchTool } from '../RetouchTool'

export function RetouchGroup() {
  const { local, disabled, cropping, sliderEvents, slideWhole, onResetGroup } = useEditPanel()
  const retouch = useWholeEdits((whole) => whole.retouch)
  if (!local) return null

  return (
    <QuickFixGroup
      name="Retouch"
      title={t('Retouch')}
      wholePhotoOnly
      onHidden={isRetouchTool(local.tool) ? local.endTool : undefined}
    >
      <RetouchTool
        state={{ retouch }}
        local={local}
        disabled={disabled || cropping}
        onSlide={slideWhole}
        sliderEvents={sliderEvents}
        onReset={() => onResetGroup('retouch')}
      />
    </QuickFixGroup>
  )
}
