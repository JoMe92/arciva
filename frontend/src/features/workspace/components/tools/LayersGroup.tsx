import { t } from '../../../../shared/i18n'
import { useEditPanel, useWholeEdits } from '../editContext'
import { LayersTool } from '../LayersTool'
import { LayerMask } from '../MaskTools'
import { QuickFixGroup } from '../QuickFixGroup'

/** The layers without a group around them, as they are above the tools on a wide screen. */
export function LayersOfPhoto({ onWholePhoto }: { onWholePhoto?: () => void }) {
  const { compact, local, disabled, cropping, sliderEvents, slideWhole } = useEditPanel()
  const layers = useWholeEdits((whole) => whole.layers)
  if (!local) return null
  return (
    <LayersTool
      compact={compact}
      state={{ layers }}
      local={local}
      disabled={disabled || cropping}
      onSlide={slideWhole}
      sliderEvents={sliderEvents}
      onWholePhoto={onWholePhoto}
    />
  )
}

/** The mask of the chosen layer as a part of its own, as it is on a wide screen. */
export function MaskOfLayer() {
  const { compact, local, disabled, cropping, sliderEvents, slideWhole } = useEditPanel()
  const layers = useWholeEdits((whole) => whole.layers)
  if (!local) return null
  return (
    <section aria-label={t('Mask')} className="px-4 pb-4 pt-1">
      <LayerMask
        state={{ layers }}
        disabled={disabled || cropping}
        onSlide={slideWhole}
        {...{ compact, local, sliderEvents }}
      />
    </section>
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
