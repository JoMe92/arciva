import { t } from '../../../../shared/i18n'
import { useEditGroup } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { SliderControl } from '../QuickFixSlider'

export function VignetteGroup() {
  const { state, set, common } = useEditGroup('vignette')

  return (
    <QuickFixGroup name="Vignette" title={t('Vignette')} wholePhotoOnly>
      <div className="space-y-4">
        <SliderControl
          label={t('Amount')}
          value={state.amount}
          min={-1}
          max={1}
          onChange={(amount) => set({ amount })}
          {...common}
        />
        <SliderControl
          label={t('Midpoint')}
          value={state.midpoint}
          min={0}
          max={1}
          initial={0.5}
          onChange={(midpoint) => set({ midpoint })}
          {...common}
        />
        <SliderControl
          label={t('Roundness')}
          value={state.roundness}
          min={-1}
          max={1}
          // Zero for the unedited photo, although the renderer counts from another place.
          center={0.5}
          onChange={(roundness) => set({ roundness })}
          {...common}
        />
        <SliderControl
          label={t('Feather')}
          value={state.feather}
          min={0}
          max={1}
          initial={0.5}
          onChange={(feather) => set({ feather })}
          {...common}
        />
      </div>
    </QuickFixGroup>
  )
}
