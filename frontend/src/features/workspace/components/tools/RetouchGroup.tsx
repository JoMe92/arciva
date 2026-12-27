import { t } from '../../../../shared/i18n'
import { useEditPanel } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { RetouchTool } from '../RetouchTool'

export function RetouchGroup() {
  const { whole, local, disabled, cropping, sliderEvents, slideWhole, onResetGroup } =
    useEditPanel()
  if (!local) return null

  return (
    <QuickFixGroup name="Retouch" title={t('Retouch')} wholePhotoOnly>
      <RetouchTool
        state={whole}
        local={local}
        disabled={disabled || cropping}
        onSlide={slideWhole}
        sliderEvents={sliderEvents}
        onReset={() => onResetGroup('retouch')}
      />
    </QuickFixGroup>
  )
}
