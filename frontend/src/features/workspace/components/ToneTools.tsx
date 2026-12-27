import { useContext, useState } from 'react'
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
import { LEVEL_GAP } from '../layers/pickTone'
import type { LocalEdits } from '../layers/useLocalEdits'
import { useShownTones } from '../shownPixels'
import { ColorWheel } from './ColorWheel'
import { ToneCurves } from './PhotoTonesPanel'
import { ActiveGroupContext, QuickFixGroup, ShownGroupsContext } from './QuickFixGroup'
import { formatSigned, SliderControl, type SliderEvents } from './QuickFixSlider'
import { ToneDroppers } from './ToneDroppers'
import { useRemembered } from '../../../shared/hooks/useRemembered'
import { t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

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

/**
 * Whether the photo has colors comes before all that changes them, so on a wide screen the
 * choice is always in sight, and the mix is a tool of its own as soon as it is of use.
 */
export function BlackWhiteTool({
  state,
  onChange,
  disabled,
  sliderEvents,
}: ToolProps<QuickFixBlackWhiteState>) {
  const title = t('Black & White')
  const oneByOne = useContext(ActiveGroupContext) !== null
  const shown = useContext(ShownGroupsContext)
  if (shown && !shown.includes(title)) return null
  const choice = (
    <SegmentedChoice
      label={t('Color or black and white')}
      name="black-white"
      options={[
        { value: 'color', label: t('Color') },
        { value: 'gray', label: title },
      ]}
      value={state.enabled ? 'gray' : 'color'}
      disabled={disabled}
      onChange={(value) => onChange((prev) => ({ ...prev, enabled: value === 'gray' }))}
    />
  )
  const mix = (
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
    </>
  )
  if (oneByOne)
    return (
      <QuickFixGroup name="Black & White" title={title}>
        <div className="space-y-4">
          {choice}
          {state.enabled ? mix : null}
        </div>
      </QuickFixGroup>
    )
  return (
    <>
      <div className="shrink-0 border-b border-border px-4 pb-3 pt-1">{choice}</div>
      {state.enabled ? (
        <QuickFixGroup name="Black & White" title={title}>
          <div className="space-y-4">{mix}</div>
        </QuickFixGroup>
      ) : null}
    </>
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
  sliderEvents,
}: ToolProps<QuickFixColorGradingState>) {
  const [part, setPart] = useRemembered(
    'workspace-grading-part',
    PARTS.map(({ value }) => value),
    'shadows'
  )
  const wheel = state[part]
  const set = (change: Partial<typeof wheel>) =>
    onChange((prev) => ({ ...prev, [part]: { ...prev[part], ...change } }))
  const common = { disabled, ...sliderEvents }
  return (
    <QuickFixGroup name="Color Grading" title={t('Color Grading')}>
      <div className="space-y-4">
        <div role="group" aria-label={t('Tones to color')} className="grid grid-cols-2 gap-3">
          {PARTS.map(({ value, label }) => {
            const { hue, saturation, luminance } = state[value]
            const changed = saturation > 1e-3 || luminance !== 0
            return (
              <div key={value} className="min-w-0 space-y-1">
                <ColorWheel
                  hue={hue}
                  saturation={saturation}
                  disabled={disabled}
                  onChange={(change) => {
                    if (value !== part) setPart(value)
                    onChange((prev) => ({ ...prev, [value]: { ...prev[value], ...change } }))
                  }}
                  sliderEvents={sliderEvents}
                />
                <button
                  type="button"
                  aria-pressed={value === part}
                  onClick={() => setPart(value)}
                  className="btn btn--plain btn--compact w-full gap-1 px-2 aria-pressed:bg-surface-muted"
                >
                  {label}
                  {changed ? ' ' : null}
                  {changed ? (
                    <span
                      role="img"
                      aria-label={t('changed')}
                      className="h-1.5 w-1.5 rounded-full bg-primary"
                    />
                  ) : null}
                </button>
              </div>
            )
          })}
        </div>
        <h4 className="text-xs font-medium text-text">
          {t('Values for “{part}”', { part: PARTS.find(({ value }) => value === part)!.label })}
        </h4>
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
        <div className="border-t border-border pt-2" />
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
