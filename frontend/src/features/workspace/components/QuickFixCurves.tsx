import ViewSegments from '../../../components/ViewSegments'
import { useRemembered } from '../../../shared/hooks/useRemembered'
import { QuickFixCurvesState, CurvePoint } from '../quickFixState'
import { QuickFixGroup } from './QuickFixGroup'
import { SliderControl, SliderControlProps } from './QuickFixSlider'
import { CurveEditor } from './CurveEditor'
import { ToneDroppers } from './ToneDroppers'
import type { LocalEdits } from '../layers/useLocalEdits'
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
  /** Without it, no tone can be taken from the photo. */
  local?: LocalEdits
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

export function QuickFixCurves({
  state,
  onChange,
  disabled,
  sliderEvents,
  local,
}: QuickFixCurvesProps) {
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
        <ViewSegments
          label={t('Channel')}
          options={CHANNELS.map(({ id, label }) => ({
            value: id,
            label,
            changed: !isStraight(state[id]),
          }))}
          value={activeChannel}
          onChange={setActiveChannel}
        />

        {/* Editor */}
        <CurveEditor
          key={activeChannel}
          points={points}
          onChange={handlePointsChange}
          color={activeColor}
          tones={shownTones}
          disabled={disabled}
          sliderEvents={sliderEvents}
          picked={local?.picked?.channel === activeChannel ? local.picked : null}
        />

        {local ? (
          <ToneDroppers
            key={`${activeChannel} dropper`}
            local={local}
            disabled={disabled}
            options={[
              {
                target: { group: 'curves', channel: activeChannel },
                label: t('Pick a tone in the photo'),
                hint: t('Choose a place. Its tone becomes a point on the curve that you can drag.'),
              },
            ]}
          />
        ) : null}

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
            className="btn btn--plain btn--compact"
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
