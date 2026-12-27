import SegmentedChoice from '../../../../components/SegmentedChoice'
import { t } from '../../../../shared/i18n'
import { useEditGroup, useEditPanel } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { SliderControl } from '../QuickFixSlider'

export function GrainGroup() {
  const { state, set, common } = useEditGroup('grain')
  const { saved, disabled, change } = useEditPanel()

  return (
    <QuickFixGroup name="Grain" title={t('Grain')} wholePhotoOnly>
      <div className="space-y-4">
        <SliderControl
          label={t('Amount')}
          value={state.amount}
          min={0}
          max={1}
          onChange={(amount) => set({ amount })}
          {...common}
        />
        <SegmentedChoice
          label={t('Size')}
          labelled
          name="grain-size"
          options={[
            { value: 'fine', label: t('Fine') },
            { value: 'medium', label: t('Medium') },
            { value: 'coarse', label: t('Coarse') },
          ]}
          value={saved.grain.size}
          disabled={disabled}
          onChange={(size) => change((prev) => ({ ...prev, grain: { ...prev.grain, size } }))}
        />
      </div>
    </QuickFixGroup>
  )
}
