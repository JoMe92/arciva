import { t } from '../../../../shared/i18n'
import { fixed } from '../../../../shared/language'
import { useEditGroup, useEditPanel } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { SliderControl } from '../QuickFixSlider'

export function DetailGroup() {
  const { state, set, common } = useEditGroup('detail')
  const { onLayer } = useEditPanel()

  return (
    <QuickFixGroup name="Detail & Denoise" title={t('Detail & Denoise')}>
      <div className="space-y-4">
        <SliderControl
          label={t('Sharpness')}
          value={state.sharpenAmount}
          min={0}
          max={1}
          onChange={(sharpenAmount) => set({ sharpenAmount })}
          {...common}
        />
        <SliderControl
          label={t('Sharpen Radius')}
          value={state.sharpenRadius}
          min={0.1}
          max={3.0}
          initial={1}
          steps={29}
          format={(value) => `${fixed(value, 1)} px`}
          onChange={(sharpenRadius) => set({ sharpenRadius })}
          {...common}
        />
        <SliderControl
          label={t('Sharpen only edges')}
          value={state.sharpenMasking}
          min={0}
          max={1}
          onChange={(sharpenMasking) => set({ sharpenMasking })}
          {...common}
        />
        <SliderControl
          label={t('Texture')}
          value={state.texture}
          min={-1}
          max={1}
          onChange={(texture) => set({ texture })}
          {...common}
        />
        <SliderControl
          label={t('Clarity')}
          value={state.clarity}
          min={-1}
          max={1}
          onChange={(clarity) => set({ clarity })}
          {...common}
        />
        <SliderControl
          label={t('Dehaze')}
          value={state.dehaze}
          min={0}
          max={1}
          onChange={(dehaze) => set({ dehaze })}
          {...common}
        />
        {onLayer ? (
          <p className="text-caption text-text-muted">
            {t('Noise and color fringes are only for the whole photo.')}
          </p>
        ) : (
          <>
            <div className="border-t border-[var(--border,#EDE1C6)] pt-2" />
            <h4 className="text-xs font-medium text-[var(--text,#1F1E1B)]">{t('Denoise')}</h4>
            <SliderControl
              label={t('Luminance')}
              value={state.denoiseLuminance}
              min={0}
              max={1}
              onChange={(denoiseLuminance) => set({ denoiseLuminance })}
              {...common}
            />
            <SliderControl
              label={t('Color')}
              value={state.denoiseColor}
              min={0}
              max={1}
              onChange={(denoiseColor) => set({ denoiseColor })}
              {...common}
            />
            <div className="border-t border-[var(--border,#EDE1C6)] pt-2" />
            <h4 className="text-xs font-medium text-[var(--text,#1F1E1B)]">
              {t('Color fringes at edges')}
            </h4>
            <SliderControl
              label={t('Purple')}
              value={state.defringePurple}
              min={0}
              max={1}
              onChange={(defringePurple) => set({ defringePurple })}
              {...common}
            />
            <SliderControl
              label={t('Green')}
              value={state.defringeGreen}
              min={0}
              max={1}
              onChange={(defringeGreen) => set({ defringeGreen })}
              {...common}
            />
          </>
        )}
      </div>
    </QuickFixGroup>
  )
}
