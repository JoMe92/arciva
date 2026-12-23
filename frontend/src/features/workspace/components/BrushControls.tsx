import { brushRadius, type BrushSettings } from '../layers/brush'
import { SliderControl } from './QuickFixSlider'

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
        label="Size"
        value={brush.size}
        min={0}
        max={1}
        initial={0.55}
        format={(size) => `${(200 * brushRadius(size)).toFixed(1)} %`}
        disabled={false}
        onChange={(size) => onChange({ ...brush, size })}
      />
      {withSoftness ? (
        <SliderControl
          label="Soft edge"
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
          label="Strength"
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
