import { SliderControl } from '../features/workspace/components/QuickFixSlider'
import { t } from '../shared/i18n'

/** Minimum tile width. The grid shares the remaining space between whole columns. */
export default function ThumbnailSize({
  value,
  min,
  max,
  initial,
  onChange,
}: {
  value: number
  min: number
  max: number
  initial: number
  onChange: (value: number) => void
}) {
  return (
    <div className="hidden w-52 shrink-0 xl:block [&_.slider-line]:min-h-control-compact [&_.slider-line]:grid-cols-[auto_minmax(0,1fr)_6.25rem]">
      <SliderControl
        inline
        label={t('Size')}
        spokenLabel={t('Thumbnail size')}
        disabled={false}
        min={min}
        max={max}
        steps={max - min}
        initial={initial}
        value={value}
        format={(size) => `${Math.round(size)} px`}
        onChange={(size) => onChange(Math.round(size))}
      />
    </div>
  )
}
