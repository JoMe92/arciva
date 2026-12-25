import { useState } from 'react'
import SegmentedChoice from '../../../components/SegmentedChoice'
import {
  MAX_POINT_COLORS,
  type GradingPart,
  type LevelChannel,
  type LevelRange,
  type PointColor,
  type QuickFixBlackWhiteState,
  type QuickFixColorGradingState,
  type QuickFixHslState,
  type QuickFixLevelsState,
} from '../quickFixState'
import type { LocalEdits } from '../layers/useLocalEdits'
import { ColorWheel } from './ColorWheel'
import { QuickFixGroup } from './QuickFixGroup'
import { formatSigned, SliderControl, type SliderEvents } from './QuickFixSlider'
import { t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

type ToolProps<T> = {
  state: T
  onChange: (updater: (prev: T) => T) => void
  disabled: boolean
  onReset: () => void
  sliderEvents: SliderEvents
}

function ResetButton({
  children,
  onClick,
  disabled,
}: {
  children: string
  onClick: () => void
  disabled: boolean
}) {
  return (
    <div className="flex justify-end">
      <button
        type="button"
        className="text-xs font-medium text-[var(--text,#1F1E1B)] underline-offset-2 hover:underline disabled:opacity-60"
        onClick={onClick}
        disabled={disabled}
      >
        {children}
      </button>
    </div>
  )
}

const LEVEL_CHANNELS: { value: LevelChannel; label: string }[] = [
  { value: 'master', label: 'RGB' },
  { value: 'red', label: t('Red') },
  { value: 'green', label: t('Green') },
  { value: 'blue', label: t('Blue') },
]
const tone = (value: number) => String(Math.round(value * 255))
/** Black always stays a little below white. */
const GAP = 0.02

export function LevelsTool({
  state,
  onChange,
  disabled,
  onReset,
  sliderEvents,
}: ToolProps<QuickFixLevelsState>) {
  const [channel, setChannel] = useState<LevelChannel>('master')
  const range = state[channel]
  const set = (change: Partial<LevelRange>) =>
    onChange((prev) => ({ ...prev, [channel]: { ...prev[channel], ...change } }))
  const common = { disabled, format: tone, steps: 255, min: 0, max: 1, ...sliderEvents }
  return (
    <QuickFixGroup name="Levels" title={t('Levels')}>
      <div className="space-y-4">
        <SegmentedChoice
          label={t('Channel of the levels')}
          name="levels-channel"
          options={LEVEL_CHANNELS}
          value={channel}
          onChange={setChannel}
        />
        <SliderControl
          {...common}
          label={t('Black point')}
          value={range.black}
          onChange={(value) => set({ black: Math.min(value, range.white - GAP) })}
        />
        <SliderControl
          {...common}
          label={t('Middle')}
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
          onChange={(value) => set({ white: Math.max(value, range.black + GAP) })}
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
        <ResetButton onClick={onReset} disabled={disabled}>
          {t('Reset levels')}
        </ResetButton>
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

export function BlackWhiteTool({
  state,
  onChange,
  disabled,
  onReset,
  sliderEvents,
}: ToolProps<QuickFixBlackWhiteState>) {
  return (
    <QuickFixGroup name="Black & White" title={t('Black & White')}>
      <div className="space-y-4">
        <label className="flex min-h-control items-center gap-2.5 text-body">
          <input
            type="checkbox"
            checked={state.enabled}
            disabled={disabled}
            onChange={(event) => {
              const enabled = event.target.checked
              onChange((prev) => ({ ...prev, enabled }))
            }}
            className="accent-primary"
          />
          {t('Show in black and white')}
        </label>
        {state.enabled ? (
          <>
            <p className="field-hint">{t('How bright each color becomes.')}</p>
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
            <ResetButton onClick={onReset} disabled={disabled}>
              {t('Reset black and white')}
            </ResetButton>
          </>
        ) : null}
      </div>
    </QuickFixGroup>
  )
}

const PARTS: { value: GradingPart; label: string }[] = [
  { value: 'shadows', label: t('Dark') },
  { value: 'midtones', label: t('Middle') },
  { value: 'highlights', label: t('Bright') },
  { value: 'global', label: t('All', undefined, 'tones') },
]

export function ColorGradingTool({
  state,
  onChange,
  disabled,
  onReset,
  sliderEvents,
}: ToolProps<QuickFixColorGradingState>) {
  const [part, setPart] = useState<GradingPart>('shadows')
  const wheel = state[part]
  const set = (change: Partial<typeof wheel>) =>
    onChange((prev) => ({ ...prev, [part]: { ...prev[part], ...change } }))
  const common = { disabled, ...sliderEvents }
  return (
    <QuickFixGroup name="Color Grading" title={t('Color Grading')}>
      <div className="space-y-4">
        <SegmentedChoice
          label={t('Tones to color')}
          name="grading-part"
          options={PARTS}
          value={part}
          onChange={setPart}
        />
        <ColorWheel
          hue={wheel.hue}
          saturation={wheel.saturation}
          disabled={disabled}
          onChange={set}
          sliderEvents={sliderEvents}
        />
        <SliderControl
          {...common}
          label={t('Hue')}
          min={0}
          max={360}
          steps={360}
          format={(value) => `${Math.round(value)}°`}
          value={wheel.hue}
          onChange={(hue) => set({ hue })}
        />
        <SliderControl
          {...common}
          label={t('Saturation')}
          min={0}
          max={1}
          value={wheel.saturation}
          onChange={(saturation) => set({ saturation })}
        />
        <SliderControl
          {...common}
          label={t('Brightness')}
          min={-1}
          max={1}
          value={wheel.luminance}
          onChange={(luminance) => set({ luminance })}
        />
        {part === 'global' ? null : (
          <>
            <SliderControl
              {...common}
              label={t('Blending')}
              min={0}
              max={1}
              initial={0.5}
              value={state.blending}
              onChange={(blending) => onChange((prev) => ({ ...prev, blending }))}
            />
            <SliderControl
              {...common}
              label={t('Balance')}
              min={-1}
              max={1}
              value={state.balance}
              onChange={(balance) => onChange((prev) => ({ ...prev, balance }))}
            />
          </>
        )}
        <ResetButton onClick={onReset} disabled={disabled}>
          {t('Reset color grading')}
        </ResetButton>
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
}: Omit<ToolProps<PointColor[]>, 'onReset'> & {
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
    <QuickFixGroup name="Point Color" title={t('Point Color')}>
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
            <ResetButton
              disabled={disabled}
              onClick={() => {
                setChosen(null)
                onChange((prev) => prev.filter((_, at) => at !== index))
              }}
            >
              {t('Remove this color')}
            </ResetButton>
          </>
        ) : null}
      </div>
    </QuickFixGroup>
  )
}
