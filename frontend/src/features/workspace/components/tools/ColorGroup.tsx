import { t } from '../../../../shared/i18n'
import { useEditGroup, useEditPanel } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { SliderControl } from '../QuickFixSlider'

export function WhiteBalance() {
  const { state, set, common } = useEditGroup('color')
  return (
    <>
      <SliderControl
        label={t('Temperature')}
        value={state.temperature}
        min={-1}
        max={1}
        onChange={(temperature) => set({ temperature })}
        {...common}
      />
      <SliderControl
        label={t('Tint')}
        value={state.tint}
        min={-1}
        max={1}
        onChange={(tint) => set({ tint })}
        {...common}
      />
    </>
  )
}

export function ColorGroup() {
  const { state, set, common } = useEditGroup('color')
  const { disabled, onAuto } = useEditPanel()

  return (
    <QuickFixGroup
      name="Color"
      title={t('Color')}
      onAuto={onAuto && !disabled ? () => onAuto('auto_white_balance') : undefined}
    >
      <div className="space-y-4">
        <WhiteBalance />
        <SliderControl
          label={t('Vibrance')}
          value={state.vibrance}
          min={-1}
          max={1}
          onChange={(vibrance) => set({ vibrance })}
          {...common}
        />
        <SliderControl
          label={t('Saturation')}
          value={state.saturation}
          min={-1}
          max={1}
          onChange={(saturation) => set({ saturation })}
          {...common}
        />
      </div>
    </QuickFixGroup>
  )
}
