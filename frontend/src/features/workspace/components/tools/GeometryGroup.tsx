import { t } from '../../../../shared/i18n'
import { useEditGroup } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'
import { SliderControl } from '../QuickFixSlider'

export function GeometryGroup() {
  const { state, set, common } = useEditGroup('geometry')

  return (
    <QuickFixGroup name="Geometry" title={t('Geometry')} wholePhotoOnly>
      <div className="space-y-4">
        <SliderControl
          label={t('Vertical')}
          value={state.vertical}
          min={-1}
          max={1}
          onChange={(vertical) => set({ vertical })}
          {...common}
        />
        <SliderControl
          label={t('Horizontal')}
          value={state.horizontal}
          min={-1}
          max={1}
          onChange={(horizontal) => set({ horizontal })}
          {...common}
        />
        <div className="border-t border-[var(--border,#EDE1C6)] pt-2" />
        <h4 className="text-xs font-medium text-[var(--text,#1F1E1B)]">{t('Distortion')}</h4>
        <SliderControl
          label={t('Lens distortion')}
          value={state.distortionK1}
          min={-1}
          max={1}
          onChange={(distortionK1) => set({ distortionK1 })}
          {...common}
        />
        <SliderControl
          label={t('Fine correction')}
          value={state.distortionK2}
          min={-1}
          max={1}
          onChange={(distortionK2) => set({ distortionK2 })}
          {...common}
        />
      </div>
    </QuickFixGroup>
  )
}
