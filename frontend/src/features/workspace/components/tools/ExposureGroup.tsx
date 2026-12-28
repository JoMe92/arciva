import { t } from '../../../../shared/i18n'
import { useEditGroup, useEditPanel } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { formatSigned, SliderControl } from '../QuickFixSlider'

export function ExposureGroup() {
  const { state, set, common } = useEditGroup('exposure')
  const { disabled, onAuto } = useEditPanel()

  return (
    <QuickFixGroup
      name="Exposure"
      title={t('Exposure')}
      onAuto={onAuto && !disabled ? () => onAuto('auto_exposure') : undefined}
    >
      <div className="space-y-4">
        <SliderControl
          label={t('Exposure')}
          value={state.exposure}
          min={-4}
          max={4}
          steps={160}
          format={(value) => `${formatSigned(value, 2)} EV`}
          onChange={(exposure) => set({ exposure })}
          {...common}
          data-testid="quickfix-exposure-slider"
        />
        <div>
          <SliderControl
            label={t('Midtones')}
            value={state.brightness}
            min={-1}
            max={1}
            onChange={(brightness) => set({ brightness })}
            {...common}
          />
          <p className="field-hint mt-3">
            {t(
              'Exposure changes all tones, as more light would. Midtones leaves black and white as they are.'
            )}
          </p>
        </div>
        <SliderControl
          label={t('Contrast')}
          value={state.contrast}
          min={0.2}
          max={2}
          center={1}
          onChange={(contrast) => set({ contrast })}
          {...common}
          data-testid="quickfix-contrast-slider"
        />
        <SliderControl
          label={t('Highlights')}
          value={state.highlights}
          min={-1}
          max={1}
          onChange={(highlights) => set({ highlights })}
          {...common}
        />
        <SliderControl
          label={t('Shadows')}
          value={state.shadows}
          min={-1}
          max={1}
          onChange={(shadows) => set({ shadows })}
          {...common}
        />
        <SliderControl
          label={t('Whites')}
          value={state.whites}
          min={-1}
          max={1}
          onChange={(whites) => set({ whites })}
          {...common}
        />
        <SliderControl
          label={t('Blacks')}
          value={state.blacks}
          min={-1}
          max={1}
          onChange={(blacks) => set({ blacks })}
          {...common}
        />
      </div>
    </QuickFixGroup>
  )
}
