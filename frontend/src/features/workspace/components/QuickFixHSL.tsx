import { useRemembered } from '../../../shared/hooks/useRemembered'
import { QuickFixHslState } from '../quickFixState'
import { QuickFixGroup } from './QuickFixGroup'
import { formatSigned, SliderControl, SliderControlProps } from './QuickFixSlider'
import { t } from '../../../shared/i18n'

type HSLChannel = keyof QuickFixHslState

const CHANNELS: { key: HSLChannel; label: string; color: string }[] = [
  { key: 'red', label: t('Red'), color: '#EF4444' },
  { key: 'orange', label: t('Orange'), color: '#F97316' },
  { key: 'yellow', label: t('Yellow'), color: '#EAB308' },
  { key: 'green', label: t('Green'), color: '#22C55E' },
  { key: 'aqua', label: t('Aqua'), color: '#06B6D4' },
  { key: 'blue', label: t('Blue'), color: '#3B82F6' },
  { key: 'purple', label: t('Purple'), color: '#A855F7' },
  { key: 'magenta', label: t('Magenta'), color: '#EC4899' },
]

type QuickFixHSLProps = {
  state: QuickFixHslState
  onChange: (updater: (prev: QuickFixHslState) => QuickFixHslState) => void
  disabled: boolean
  sliderEvents: Pick<
    SliderControlProps,
    'onPointerDown' | 'onPointerUp' | 'onPointerCancel' | 'onBlur'
  >
}

export function QuickFixHSL({ state, onChange, disabled, sliderEvents }: QuickFixHSLProps) {
  const [activeChannel, setActiveChannel] = useRemembered(
    'workspace-hsl-color',
    CHANNELS.map(({ key }) => key),
    'red'
  )

  const current = state[activeChannel]

  const updateChannel = (key: keyof typeof current, value: number) => {
    onChange((prev) => ({
      ...prev,
      [activeChannel]: { ...prev[activeChannel], [key]: value },
    }))
  }

  return (
    <QuickFixGroup name="HSL" title="HSL">
      <div className="space-y-4">
        {/* Channel Selector */}
        <div className="flex flex-wrap gap-2">
          {CHANNELS.map(({ key, label, color }) => {
            const isActive = activeChannel === key
            const changed = Object.values(state[key]).some((value) => Math.abs(value) > 1e-3)
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveChannel(key)}
                disabled={disabled}
                title={label}
                className={`relative touch-compact h-6 w-6 rounded-full pointer-coarse:h-9 pointer-coarse:w-9 border border-[var(--border-strong,#C8BFAF)] transition focus:outline-none focus:ring-2 focus:ring-offset-1 ${isActive ? 'ring-2 ring-blue-500 ring-offset-2' : ''}`}
                style={{ backgroundColor: color }}
                aria-label={changed ? t('{name}, changed', { name: label }) : label}
                aria-pressed={isActive}
              >
                {changed ? (
                  <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-surface bg-text" />
                ) : null}
              </button>
            )
          })}
        </div>

        {/* Sliders for active channel */}
        <div className="space-y-4 rounded bg-[var(--surface-muted,#F3EBDD)] p-3">
          <h4 className="text-xs font-semibold text-text">
            {CHANNELS.find(({ key }) => key === activeChannel)?.label}
          </h4>
          <SliderControl
            label={t('Hue')}
            value={current.hue}
            min={-1}
            max={1}
            steps={60}
            format={(value) => `${formatSigned(value * 30)}°`}
            disabled={disabled}
            onChange={(v) => updateChannel('hue', v)}
            {...sliderEvents}
          />
          <SliderControl
            label={t('Saturation')}
            value={current.saturation}
            min={-1}
            max={1}
            disabled={disabled}
            onChange={(v) => updateChannel('saturation', v)}
            {...sliderEvents}
          />
          <SliderControl
            label={t('Luminance')}
            value={current.luminance}
            min={-1}
            max={1}
            disabled={disabled}
            onChange={(v) => updateChannel('luminance', v)}
            {...sliderEvents}
          />
        </div>
      </div>
    </QuickFixGroup>
  )
}
