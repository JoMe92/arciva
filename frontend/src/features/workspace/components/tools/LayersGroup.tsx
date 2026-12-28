import { t } from '../../../../shared/i18n'
import { useEditPanel } from '../editContext'
import { LayersTool } from '../LayersTool'
import { LayerMask } from '../MaskTools'
import { QuickFixGroup } from '../QuickFixGroup'

/** The layers without a group around them, as they are above the tools on a wide screen. */
export function LayersOfPhoto(props: { onWholePhoto?: () => void; onMask?: () => void }) {
  const { compact, whole, local, disabled, cropping } = useEditPanel()
  if (!local) return null
  return (
    <LayersTool
      compact={compact}
      state={whole}
      local={local}
      disabled={disabled || cropping}
      {...props}
    />
  )
}

/** The mask of the chosen layer, as a part of its own before the others. */
export function MaskOfLayer() {
  const { compact, whole, local, disabled, cropping, sliderEvents, slideWhole } = useEditPanel()
  if (!local) return null
  return (
    <section aria-label={t('Mask')} className={compact ? 'px-1' : 'px-4 pb-4 pt-1'}>
      <LayerMask
        state={whole}
        disabled={disabled || cropping}
        onSlide={slideWhole}
        {...{ compact, local, sliderEvents }}
      />
    </section>
  )
}

export function LayersGroup(props: { onWholePhoto: () => void; onMask: () => void }) {
  const { compact, local } = useEditPanel()
  if (!compact || !local) return null
  return (
    <QuickFixGroup name="Layers" title={t('Layers')}>
      <LayersOfPhoto {...props} />
    </QuickFixGroup>
  )
}
