import SegmentedChoice from '../../../../components/SegmentedChoice'
import { t } from '../../../../shared/i18n'
import { SIMPLE_SIZES } from '../../grain/films'
import { GrainFilms } from '../../grain/GrainFilms'
import { useKnowsFilms } from '../../grain/support'
import { useEditGroup, useEditPanel } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { SliderControl } from '../QuickFixSlider'

export function GrainGroup() {
  return (
    <QuickFixGroup name="Grain" title={t('Grain')} wholePhotoOnly>
      <GrainControls />
    </QuickFixGroup>
  )
}

/** Only there while the tool is open. */
function GrainControls() {
  const knowsFilms = useKnowsFilms()
  if (knowsFilms === null) return <div className="min-h-32" />
  return knowsFilms ? <GrainFilms /> : <SimpleGrain />
}

/** What a renderer before 0.9 can do. */
function SimpleGrain() {
  const { state, set, common } = useEditGroup('grain')
  const { saved, disabled, change } = useEditPanel()
  return (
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
        options={SIMPLE_SIZES}
        value={saved.grain.size}
        disabled={disabled}
        onChange={(size) => change((prev) => ({ ...prev, grain: { ...prev.grain, size } }))}
      />
    </div>
  )
}
