import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GradingPart, GradingWheel, QuickFixColorGradingState } from '../quickFixState'
import { ColorWheel } from './ColorWheel'
import { QuickFixGroup } from './QuickFixGroup'
import { ResetIcon, SliderControl, ValueField, type SliderEvents } from './QuickFixSlider'
import { AllFourIcon, EnlargeIcon } from '../../../shared/icons/SizeIcons'
import { t } from '../../../shared/i18n'

const PARTS: { value: GradingPart; label: string }[] = [
  { value: 'shadows', label: t('Dark') },
  { value: 'midtones', label: t('Mids') },
  { value: 'highlights', label: t('Bright') },
  { value: 'global', label: t('All', undefined, 'tones') },
]
const UNCHANGED: GradingWheel = { hue: 0, saturation: 0, luminance: 0 }

type WheelProps = GradingWheel & {
  part: GradingPart
  label: string
  disabled: boolean
  onChange: (part: GradingPart, change: Partial<GradingWheel>) => void
  /** Null shows all four. */
  onEnlarge: (part: GradingPart | null) => void
  sliderEvents: SliderEvents
}

/**
 * The four wheels are drawn anew only when their own numbers change, as a drag does it for
 * every picture of the screen. So what they get as functions has to stay the same.
 */
function useSteady(
  onChange: (updater: (prev: QuickFixColorGradingState) => QuickFixColorGradingState) => void,
  sliderEvents: SliderEvents
) {
  const newest = useRef({ onChange, sliderEvents })
  useLayoutEffect(() => {
    newest.current = { onChange, sliderEvents }
  })
  const change = useCallback(
    (part: GradingPart, values: Partial<GradingWheel>) =>
      newest.current.onChange((prev) => ({ ...prev, [part]: { ...prev[part], ...values } })),
    []
  )
  const events = useMemo<SliderEvents>(
    () => ({
      onPointerDown: (event) => newest.current.sliderEvents.onPointerDown?.(event),
      onPointerUp: (event) => newest.current.sliderEvents.onPointerUp?.(event),
      onPointerCancel: (event) => newest.current.sliderEvents.onPointerCancel?.(event),
      onBlur: (event) => newest.current.sliderEvents.onBlur?.(event),
    }),
    []
  )
  return { change, events }
}

function Wheel({ part, label, hue, saturation, disabled, onChange, sliderEvents }: WheelProps) {
  return (
    <ColorWheel
      label={t('Color, {tones}', { tones: label })}
      hue={hue}
      saturation={saturation}
      disabled={disabled}
      onChange={(change) => onChange(part, change)}
      sliderEvents={sliderEvents}
    />
  )
}

function Brightness({ part, label, luminance, disabled, onChange, sliderEvents }: WheelProps) {
  return (
    <SliderControl
      label={t('Brightness')}
      spokenLabel={t('Brightness, {tones}', { tones: label })}
      min={-1}
      max={1}
      value={luminance}
      disabled={disabled}
      onChange={(value) => onChange(part, { luminance: value })}
      {...sliderEvents}
    />
  )
}

function ResetWheel({ part, label, hue, saturation, luminance, disabled, onChange }: WheelProps) {
  const name = t('Reset {label}', { label })
  return (
    <button
      type="button"
      // Without changes it is hidden, but keeps its place.
      disabled={disabled || (hue === 0 && saturation === 0 && luminance === 0)}
      onClick={() => onChange(part, UNCHANGED)}
      aria-label={name}
      title={name}
      className="icon-button icon-button--plain -mr-2 disabled:invisible"
    >
      <ResetIcon />
    </button>
  )
}

const SmallWheel = memo(function SmallWheel(props: WheelProps) {
  const { part, label, onEnlarge } = props
  return (
    <div role="group" aria-label={label} className="min-w-0">
      <div className="mx-auto max-w-36">
        <Wheel {...props} />
      </div>
      <div className="wide-bar mt-1 flex items-center justify-between">
        <button
          type="button"
          data-part={part}
          aria-label={t('Enlarge {label}', { label })}
          title={t('Enlarge {label}', { label })}
          onClick={() => onEnlarge(part)}
          className="btn btn--plain btn--compact -ml-2 min-w-0 flex-shrink gap-1.5 px-2"
        >
          <span className="truncate">{label}</span>
          <EnlargeIcon className="h-4 w-4 flex-shrink-0 text-text-muted" />
        </button>
        <ResetWheel {...props} />
      </div>
      <Brightness {...props} />
    </div>
  )
})

/** Exactly as large as the four small ones together, so that nothing moves. */
function LargeWheel(props: WheelProps) {
  const { part, label, hue, saturation, disabled, onChange, onEnlarge } = props
  const back = useRef<HTMLButtonElement | null>(null)
  const wheel = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    back.current?.focus({ preventScroll: true })
    // Only as far as needed: on a phone, it may lie above what is in sight.
    wheel.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  const numbers = [
    {
      name: t('Hue'),
      text: `${Math.round(hue)}°`,
      changed: hue !== 0,
      set: (value: number) => ({ hue: Math.max(0, Math.min(Math.round(value), 360)) }),
    },
    {
      name: t('Saturation'),
      text: String(Math.round(saturation * 100)),
      changed: saturation !== 0,
      set: (value: number) => ({ saturation: Math.max(0, Math.min(value / 100, 1)) }),
    },
  ]
  return (
    <div
      role="group"
      aria-label={label}
      className="absolute inset-0 flex flex-col"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        // It would also leave the photo.
        event.stopPropagation()
        onEnlarge(null)
      }}
    >
      {/* On a phone it is smaller: beside it, a finger needs room to scroll the tools. */}
      <div className="grid min-h-0 shrink basis-72 justify-items-center [container-type:size] pointer-coarse:basis-60">
        <div ref={wheel} className="w-[min(100cqw,100cqh)]">
          <Wheel {...props} />
        </div>
      </div>
      <div className="wide-bar mt-1 flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-footnote font-semibold">{label}</span>
        <button
          ref={back}
          type="button"
          onClick={() => onEnlarge(null)}
          className="btn btn--plain btn--compact gap-1.5 px-2"
        >
          <AllFourIcon className="h-4 w-4 text-text-muted" />
          {t('All wheels')}
        </button>
        <ResetWheel {...props} />
      </div>
      <div className="flex justify-between text-xs font-medium">
        {numbers.map(({ name, text, changed, set }) => (
          <span key={name} className="flex h-8 items-center gap-2 pointer-coarse:h-11">
            {name}
            <ValueField
              label={name}
              text={text}
              signed={false}
              changed={changed}
              disabled={disabled}
              onEnter={(value) => onChange(part, set(value))}
            />
          </span>
        ))}
      </div>
      <Brightness {...props} />
    </div>
  )
}

export function ColorGradingTool({
  state,
  onChange,
  disabled,
  sliderEvents,
  title = t('Color Grading'),
}: {
  /** In black and white it tones the grays, and is called so. */
  title?: string
  state: QuickFixColorGradingState
  onChange: (updater: (prev: QuickFixColorGradingState) => QuickFixColorGradingState) => void
  disabled: boolean
  sliderEvents: SliderEvents
}) {
  const [large, setLarge] = useState<GradingPart | null>(null)
  const all = useRef<HTMLDivElement | null>(null)
  /** Whose name gets the focus back. */
  const left = useRef<GradingPart | null>(null)
  const { change, events } = useSteady(onChange, sliderEvents)
  const enlarge = useCallback((part: GradingPart | null) => {
    setLarge((before) => {
      left.current = part ? null : before
      return part
    })
  }, [])
  useLayoutEffect(() => {
    if (large || !left.current) return
    const name = all.current?.querySelector<HTMLElement>(`[data-part="${left.current}"]`)
    name?.focus({ preventScroll: true })
    name?.scrollIntoView?.({ block: 'nearest' })
    left.current = null
  }, [large])

  const wheelProps = ({ value, label }: (typeof PARTS)[number]): WheelProps => ({
    part: value,
    label,
    hue: state[value].hue,
    saturation: state[value].saturation,
    luminance: state[value].luminance,
    disabled,
    onChange: change,
    onEnlarge: enlarge,
    sliderEvents: events,
  })
  const enlarged = PARTS.find(({ value }) => value === large)
  const common = { disabled, ...sliderEvents }
  return (
    <QuickFixGroup name="Color Grading" title={title}>
      <div className="space-y-4">
        <div className="relative">
          <div
            ref={all}
            aria-hidden={enlarged ? true : undefined}
            className={`grid grid-cols-2 gap-x-3 gap-y-4 ${enlarged ? 'invisible' : ''}`}
          >
            {PARTS.map((entry) => (
              <SmallWheel key={entry.value} {...wheelProps(entry)} />
            ))}
          </div>
          {enlarged ? <LargeWheel {...wheelProps(enlarged)} /> : null}
        </div>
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
