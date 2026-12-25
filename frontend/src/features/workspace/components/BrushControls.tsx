import { brushRadius, type BrushSettings } from '../layers/brush'
import { SliderControl } from './QuickFixSlider'
import { t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

export function BrushControls({
  brush,
  onChange,
  withOpacity = false,
  withSoftness = true,
}: {
  brush: BrushSettings
  onChange: (brush: BrushSettings) => void
  withOpacity?: boolean
  withSoftness?: boolean
}) {
  return (
    <>
      <SliderControl
        label={t('Size')}
        value={brush.size}
        min={0}
        max={1}
        initial={0.55}
        format={(size) => `${fixed(200 * brushRadius(size), 1)} %`}
        disabled={false}
        onChange={(size) => onChange({ ...brush, size })}
      />
      {withSoftness ? (
        <SliderControl
          label={t('Soft edge')}
          value={brush.softness}
          min={0}
          max={1}
          initial={0.5}
          disabled={false}
          onChange={(softness) => onChange({ ...brush, softness })}
        />
      ) : null}
      {withOpacity ? (
        <SliderControl
          label={t('Strength')}
          value={brush.opacity}
          min={0}
          max={1}
          initial={1}
          disabled={false}
          onChange={(opacity) => onChange({ ...brush, opacity })}
        />
      ) : null}
    </>
  )
}
