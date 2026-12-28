import { t } from '../../../../shared/i18n'
import { useEditPanel } from '../editContext'
import { LayersTool } from '../LayersTool'
import { QuickFixGroup } from '../QuickFixGroup'

/** The layers without a group around them, as they are above the tools on a wide screen. */
export function LayersOfPhoto() {
  const { compact, whole, local, disabled, cropping, sliderEvents, slideWhole } = useEditPanel()
  if (!local) return null
  return (
    <LayersTool
      compact={compact}
      state={whole}
      local={local}
      disabled={disabled || cropping}
      onSlide={slideWhole}
      sliderEvents={sliderEvents}
    />
  )
}

export function LayersGroup() {
  const { compact, local } = useEditPanel()
  if (!compact || !local) return null
  return (
    <QuickFixGroup name="Layers" title={t('Layers')}>
      <LayersOfPhoto />
    </QuickFixGroup>
  )
}
