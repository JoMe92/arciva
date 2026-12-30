import { useState, type ReactNode } from 'react'
import SegmentedChoice from '../../../components/SegmentedChoice'
import Disclosure from '../../../components/Disclosure'
import {
  MAX_POINT_COLORS,
  type LevelChannel,
  type LevelRange,
  type PointColor,
  type QuickFixBlackWhiteState,
  type QuickFixHslState,
  type QuickFixLevelsState,
} from '../quickFixState'
import { LEVEL_GAP } from '../layers/pickTone'
import type { LocalEdits } from '../layers/useLocalEdits'
import { useShownTones } from '../shownPixels'
import { ToneCurves } from './PhotoTonesPanel'
import { QuickFixGroup } from './QuickFixGroup'
import { formatSigned, SliderControl, type SliderEvents } from './QuickFixSlider'
import { ToneDroppers } from './ToneDroppers'
import { useRemembered } from '../../../shared/hooks/useRemembered'
import { t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

/** For the panel, which looks for all tools of tones and colors here. */
export { ColorGradingTool } from './ColorGradingTool'

type ToolProps<T> = {
  state: T
  onChange: (updater: (prev: T) => T) => void
  disabled: boolean
  sliderEvents: SliderEvents
}

const LEVEL_CHANNELS: { value: LevelChannel; label: string }[] = [
  { value: 'master', label: 'RGB' },
  { value: 'red', label: t('Red') },
  { value: 'green', label: t('Green') },
  { value: 'blue', label: t('Blue') },
]
const tone = (value: number) => String(Math.round(value * 255))
const isUnchanged = ({ black, gamma, white, outBlack, outWhite }: LevelRange) =>
  [black, gamma - 1, white - 1, outBlack, outWhite - 1].every((part) => Math.abs(part) < 1e-3)

export function LevelsTool({
  state,
  onChange,
  disabled,
  sliderEvents,
  local,
}: ToolProps<QuickFixLevelsState> & {
  /** Without it, no tone can be taken from the photo. */
  local?: LocalEdits
}) {
  const [channel, setChannel] = useRemembered(
    'workspace-levels-channel',
    LEVEL_CHANNELS.map(({ value }) => value),
    'master'
  )
  const range = state[channel]
  const { open, tones } = useShownTones()
  const set = (change: Partial<LevelRange>) =>
    onChange((prev) => ({ ...prev, [channel]: { ...prev[channel], ...change } }))
  const common = { disabled, format: tone, steps: 255, min: 0, max: 1, ...sliderEvents }
  return (
    <QuickFixGroup name="Levels" title={t('Levels')}>
      <div className="space-y-4">
        <SegmentedChoice
          label={t('Channel of the levels')}
          name="levels-channel"
          options={LEVEL_CHANNELS.map((option) => ({
            ...option,
            changed: !isUnchanged(state[option.value]),
          }))}
          value={channel}
          onChange={setChannel}
        />
        {open ? (
          <div className="overflow-hidden rounded-field bg-photo-backdrop">
            <ToneCurves tones={tones} only={channel === 'master' ? undefined : channel} />
          </div>
        ) : null}
        {local ? (
          <ToneDroppers
            key={channel}
            local={local}
            disabled={disabled}
            options={[
              {
                target: { group: 'levels', channel, end: 'black' },
                label: t('Pick black'),
                hint: t('Choose a place in the photo that should be black.'),
              },
              {
                target: { group: 'levels', channel, end: 'white' },
                label: t('Pick white'),
                hint: t('Choose a place in the photo that should be white.'),
              },
            ]}
          />
        ) : null}
        <SliderControl
          {...common}
          label={t('Black point')}
          value={range.black}
          onChange={(value) => set({ black: Math.min(value, range.white - LEVEL_GAP) })}
        />
        <SliderControl
          {...common}
          label={t('Midtones')}
          min={0.2}
          max={5}
          center={1}
          steps={200}
          format={(value) => fixed(value, 2)}
          value={range.gamma}
          onChange={(gamma) => set({ gamma })}
        />
        <SliderControl
          {...common}
          label={t('White point')}
          initial={1}
          value={range.white}
          onChange={(value) => set({ white: Math.max(value, range.black + LEVEL_GAP) })}
        />
        <SliderControl
          {...common}
          label={t('Darkest tone')}
          value={range.outBlack}
          onChange={(outBlack) => set({ outBlack })}
        />
        <SliderControl
          {...common}
          label={t('Brightest tone')}
          initial={1}
          value={range.outWhite}
          onChange={(outWhite) => set({ outWhite })}
        />
      </div>
    </QuickFixGroup>
  )
}

const MIXED: { key: keyof QuickFixHslState; label: string }[] = [
  { key: 'red', label: t('Reds') },
  { key: 'orange', label: t('Oranges') },
  { key: 'yellow', label: t('Yellows') },
  { key: 'green', label: t('Greens') },
  { key: 'aqua', label: t('Aquas') },
  { key: 'blue', label: t('Blues') },
  { key: 'purple', label: t('Purples') },
  { key: 'magenta', label: t('Magentas') },
]

type Mix = Record<keyof QuickFixHslState, number>
const mixOf = (
  red: number,
  orange: number,
  yellow: number,
  green: number,
  aqua: number,
  blue: number,
  purple: number,
  magenta: number
): Mix => ({ red, orange, yellow, green, aqua, blue, purple, magenta })

/** Like a colored glass in front of the lens: its own color becomes brighter, the opposite darker. */
const FILTERS: { value: string; label: string; mix: Mix }[] = [
  { value: 'none', label: t('None', undefined, 'filter'), mix: mixOf(0, 0, 0, 0, 0, 0, 0, 0) },
  { value: 'yellow', label: t('Yellow'), mix: mixOf(0.1, 0.15, 0.2, 0.1, -0.15, -0.35, -0.2, 0) },
  {
    value: 'orange',
    label: t('Orange'),
    mix: mixOf(0.25, 0.3, 0.2, -0.05, -0.35, -0.55, -0.25, 0.1),
  },
  { value: 'red', label: t('Red'), mix: mixOf(0.45, 0.35, 0.1, -0.25, -0.6, -0.8, -0.25, 0.3) },
  {
    value: 'green',
    label: t('Green'),
    mix: mixOf(-0.3, -0.1, 0.15, 0.4, 0.1, -0.2, -0.3, -0.35),
  },
]

export function BlackWhiteTool({
  state,
  onChange,
  disabled,
  sliderEvents,
  onFilter,
  children,
}: ToolProps<QuickFixBlackWhiteState> & {
  /** A filter is one step to undo, with its own name. */
  onFilter: (mix: Record<keyof QuickFixHslState, number>) => void
  /** What is needed rarely. */
  children?: ReactNode
}) {
  const filter = FILTERS.find(({ mix }) =>
    MIXED.every(({ key }) => Math.abs(mix[key] - state[key]) < 1e-3)
  )
  return (
    <QuickFixGroup name="Black & White" title={t('Black & White')}>
      <div className="space-y-4">
        <div>
          <SegmentedChoice
            label={t('Color filter')}
            labelled
            name="black-white-filter"
            options={FILTERS}
            value={filter?.value ?? ''}
            disabled={disabled}
            wraps
            onChange={(value) => {
              const chosen = FILTERS.find((entry) => entry.value === value)
              if (chosen) onFilter(chosen.mix)
            }}
          />
          <p className="field-hint">
            {t('Sets how bright each color becomes. You can change it below.')}
          </p>
        </div>
        {/* Two columns for fingers, so that a phone shows all of them at once (LAY-20). With large
            text, there is only room for the names in one. */}
        <div className="grid gap-x-4 gap-y-2 pointer-coarse:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] pointer-coarse:gap-y-0">
          {MIXED.map(({ key, label }) => (
            <SliderControl
              key={key}
              label={label}
              min={-1}
              max={1}
              value={state[key]}
              disabled={disabled}
              onChange={(value) => onChange((prev) => ({ ...prev, [key]: value }))}
              {...sliderEvents}
            />
          ))}
        </div>
        {children ? <Disclosure title={t('More')}>{children}</Disclosure> : null}
      </div>
    </QuickFixGroup>
  )
}

const percent = (value: number) => `${Math.round(value * 100)}%`
const cssColor = ({ hue, saturation, luminance }: PointColor) =>
  `hsl(${Math.round(hue)} ${percent(saturation)} ${percent(luminance)})`

export function PointColorTool({
  state,
  onChange,
  disabled,
  sliderEvents,
  local,
}: ToolProps<PointColor[]> & {
  /** Without it, no color can be taken from the photo. */
  local?: LocalEdits
}) {
  const [chosen, setChosen] = useState<number | null>(null)
  // A new color is chosen at once.
  const index = chosen !== null && state[chosen] ? chosen : state.length - 1
  const point = state[index]
  const picking = local?.tool?.type === 'point' ? local.tool : null
  const set = (change: Partial<PointColor>) =>
    onChange((prev) => prev.map((old, at) => (at === index ? { ...old, ...change } : old)))
  const common = { disabled, ...sliderEvents }
  return (
    <QuickFixGroup
      name="Point Color"
      title={t('Point Color')}
      onHidden={picking ? local?.endTool : undefined}
    >
      <div className="space-y-4">
        {state.length ? (
          <div role="group" aria-label={t('Chosen colors')} className="flex flex-wrap gap-2">
            {state.map((entry, at) => (
              <button
                // Colors have no name, and their order does not change.
                key={at}
                type="button"
                disabled={disabled}
                aria-label={t('Color {value}', { value: at + 1 })}
                aria-pressed={at === index}
                onClick={() => setChosen(at)}
                className="color-swatch"
                style={{ backgroundColor: cssColor(entry) }}
              />
            ))}
          </div>
        ) : (
          <p className="field-hint">
            {t('Take a color from the photo, and change only colors that are similar to it.')}
          </p>
        )}
        {picking ? (
          <div className="flex items-center gap-2">
            <p role="status" className="flex-1 text-body">
              {t('Tap the color in the photo.')}
            </p>
            <button
              type="button"
              onClick={() => local?.selectTool(null)}
              className="btn btn--secondary"
            >
              {t('Cancel')}
            </button>
          </div>
        ) : local ? (
          <button
            type="button"
            disabled={disabled || local.working || state.length >= MAX_POINT_COLORS}
            onClick={() => {
              setChosen(null)
              local.selectTool({ type: 'point', index: null })
            }}
            className="btn btn--secondary w-full"
          >
            {t('Take a color')}
          </button>
        ) : null}
        {point ? (
          <>
            <SliderControl
              {...common}
              label={t('Hue')}
              min={-1}
              max={1}
              steps={60}
              format={(value) => `${formatSigned(value * 30)}°`}
              value={point.hueShift}
              onChange={(hueShift) => set({ hueShift })}
            />
            <SliderControl
              {...common}
              label={t('Saturation')}
              min={-1}
              max={1}
              value={point.saturationShift}
              onChange={(saturationShift) => set({ saturationShift })}
            />
            <SliderControl
              {...common}
              label={t('Brightness')}
              min={-1}
              max={1}
              value={point.luminanceShift}
              onChange={(luminanceShift) => set({ luminanceShift })}
            />
            <SliderControl
              {...common}
              label={t('Even out')}
              min={0}
              max={1}
              value={point.uniformity}
              onChange={(uniformity) => set({ uniformity })}
            />
            <SliderControl
              {...common}
              label={t('Range')}
              min={0}
              max={1}
              initial={0.25}
              value={point.range}
              onChange={(range) => set({ range })}
            />
            <p className="field-hint">
              {t('Even out makes similar colors more alike, for example red spots on skin.')}
            </p>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setChosen(null)
                onChange((prev) => prev.filter((_, at) => at !== index))
              }}
              className="btn btn--plain btn--compact ml-auto"
            >
              {t('Remove this color')}
            </button>
          </>
        ) : null}
      </div>
    </QuickFixGroup>
  )
}
