import { t } from '../../../../shared/i18n'
import { withGeometry } from '../../perspective/framing'
import type { QuickFixGeometryState } from '../../quickFixState'
import { useEditPanel, useShownGroup } from '../editContext'
import { PerspectiveControls } from '../PerspectiveControls'
import { QuickFixGroup } from '../QuickFixGroup'
import { SliderControl } from '../QuickFixSlider'

export function GeometryGroup() {
  const { slide, disabled, cropping, sliderEvents, lines, photoRatio } = useEditPanel()
  const state = useShownGroup('geometry')
  // The crop keeps out of the corners that a new perspective leaves empty.
  const set = (values: Partial<QuickFixGeometryState>) =>
    slide((prev) => withGeometry(prev, { ...prev.geometry, ...values }, photoRatio))
  const common = { disabled: disabled || cropping, ...sliderEvents }

  return (
    <QuickFixGroup
      name="Geometry"
      title={t('Geometry')}
      subtitle={lines ? t('Straighten buildings with lines') : undefined}
      onHidden={lines?.active ? lines.close : undefined}
      wholePhotoOnly
    >
      <div className="space-y-4">
        {lines ? (
          <>
            <PerspectiveControls tool={lines} />
            <div className="border-t border-border pt-2" />
            <h4 className="text-xs font-medium">{t('By hand')}</h4>
          </>
        ) : null}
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
        <div className="border-t border-border pt-2" />
        <h4 className="text-xs font-medium text-text">{t('Distortion')}</h4>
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
