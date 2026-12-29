import { t } from '../../../../shared/i18n'
import { useEditGroup, useEditPanel } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { SliderControl } from '../QuickFixSlider'
import { useWithoutColors } from './ColorOrGray'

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
  // What is saved goes on acting. Moving it would only change the grays in a strange way.
  const ofColors = { ...common, disabled: disabled || useWithoutColors() !== null }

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
          {...ofColors}
        />
        <SliderControl
          label={t('Saturation')}
          value={state.saturation}
          min={-1}
          max={1}
          onChange={(saturation) => set({ saturation })}
          {...ofColors}
        />
      </div>
    </QuickFixGroup>
  )
}
