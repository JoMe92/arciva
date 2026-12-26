import { useRemembered } from '../../../shared/hooks/useRemembered'
import { QuickFixCurvesState, CurvePoint } from '../quickFixState'
import { QuickFixGroup } from './QuickFixGroup'
import { SliderControl, SliderControlProps } from './QuickFixSlider'
import { CurveEditor } from './CurveEditor'
import { highestTone } from '../photoTones'
import { useShownTones } from '../shownPixels'
import { t } from '../../../shared/i18n'

type QuickFixCurvesProps = {
  state: QuickFixCurvesState
  onChange: (updater: (prev: QuickFixCurvesState) => QuickFixCurvesState) => void
  disabled: boolean
  sliderEvents: Pick<
    SliderControlProps,
    'onPointerDown' | 'onPointerUp' | 'onPointerCancel' | 'onBlur'
  >
}

const isStraight = (points: CurvePoint[]) => points.every(({ x, y }) => Math.abs(x - y) < 1e-3)

type Channel = 'master' | 'luminance' | 'red' | 'green' | 'blue'

const CHANNELS: { id: Channel; label: string; color: string }[] = [
  { id: 'master', label: 'RGB', color: 'var(--text,#1F1E1B)' },
  { id: 'luminance', label: t('Light', undefined, 'luminance'), color: 'var(--text,#1F1E1B)' },
  { id: 'red', label: t('Red'), color: '#EF4444' }, // red-500
  { id: 'green', label: t('Green'), color: '#22C55E' }, // green-500
  { id: 'blue', label: t('Blue'), color: '#3B82F6' }, // blue-500
]

export function QuickFixCurves({ state, onChange, disabled, sliderEvents }: QuickFixCurvesProps) {
  const [activeChannel, setActiveChannel] = useRemembered(
    'workspace-curve-channel',
    CHANNELS.map(({ id }) => id),
    'master'
  )

  const points = state[activeChannel]
  const { tones } = useShownTones()
  const shownTones = tones
    ? (activeChannel === 'master' || activeChannel === 'luminance'
        ? (['red', 'green', 'blue'] as const)
        : [activeChannel]
      ).map((name) => ({ values: tones[name], highest: highestTone(tones) }))
    : []
  const activeColor = CHANNELS.find((c) => c.id === activeChannel)?.color || 'currentColor'

  const handlePointsChange = (newPoints: CurvePoint[]) => {
    onChange((prev) => ({
      ...prev,
      [activeChannel]: newPoints,
    }))
  }

  const resetChannel = () => {
    // Default curve is 0,0 to 1,1
    const defaultCurve = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]
    handlePointsChange(defaultCurve)
  }

  return (
    <QuickFixGroup name="Curves" title={t('Curves')}>
      <div className="space-y-4">
        {/* Channel Select */}
        <div className="grid grid-cols-5 gap-1 p-1 bg-[var(--surface-muted,#F3EBDD)] rounded-lg border border-[var(--border,#EDE1C6)]">
          {CHANNELS.map((channel) => {
            const isActive = activeChannel === channel.id
            const changed = !isStraight(state[channel.id])
            return (
              <button
                key={channel.id}
                type="button"
                onClick={() => setActiveChannel(channel.id)}
                aria-pressed={isActive}
                disabled={disabled}
                className={`
                                    rounded-md py-1 text-[11px] font-bold uppercase tracking-wider transition-all
                                    ${
                                      isActive
                                        ? 'bg-[var(--surface,#FFFFFF)] shadow-sm scale-100'
                                        : 'text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)] hover:bg-black/5 scale-95'
                                    }
                                `}
                style={{
                  color: isActive ? channel.color : undefined,
                }}
              >
                {channel.label}
                {changed ? ' ' : null}
                {changed ? (
                  <span
                    role="img"
                    aria-label={t('changed')}
                    className="inline-block h-1.5 w-1.5 rounded-full bg-current align-middle"
                  />
                ) : null}
              </button>
            )
          })}
        </div>

        {/* Editor */}
        <CurveEditor
          key={activeChannel}
          points={points}
          onChange={handlePointsChange}
          color={activeColor}
          tones={shownTones}
          disabled={disabled}
          sliderEvents={sliderEvents}
        />

        <SliderControl
          label={t('Intensity')}
          value={state.intensity}
          min={0}
          max={1}
          initial={1}
          disabled={disabled}
          onChange={(value) => onChange((prev) => ({ ...prev, intensity: value }))}
          {...sliderEvents}
        />

        <div className="flex justify-end">
          <button
            type="button"
            className="text-xs font-medium text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)] disabled:opacity-60"
            onClick={resetChannel}
            disabled={disabled}
          >
            {t('Reset channel')}
          </button>
        </div>
      </div>
    </QuickFixGroup>
  )
}
