import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GradingPart, GradingWheel, QuickFixColorGradingState } from '../quickFixState'
import { ColorWheel } from './ColorWheel'
import { useWheelLayout, type WheelForm, type WheelLayout } from './wheelLayout'
import { QuickFixGroup } from './QuickFixGroup'
import {
  formatSigned,
  ResetIcon,
  SliderControl,
  ValueField,
  type SliderEvents,
} from './QuickFixSlider'
import { AllFourIcon, EnlargeIcon } from '../../../shared/icons/SizeIcons'
import { useBack } from '../../../shared/back'
import { t } from '../../../shared/i18n'

const PARTS: { value: GradingPart; label: string }[] = [
  { value: 'shadows', label: t('Shadows') },
  { value: 'midtones', label: t('Midtones') },
  { value: 'highlights', label: t('Highlights') },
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
      onClick={(event) => {
        // The button is gone then. After a click, the keys belong to the photos.
        const wheel = event.currentTarget
          .closest('[role=group]')
          ?.querySelector<HTMLElement>('.color-wheel')
        if (event.detail === 0) wheel?.focus({ preventScroll: true })
        onChange(part, UNCHANGED)
      }}
      aria-label={name}
      title={name}
      className="icon-button icon-button--plain disabled:invisible"
    >
      <ResetIcon />
    </button>
  )
}

const SmallWheel = memo(function SmallWheel({
  form,
  size,
  ...props
}: WheelProps & { form: WheelForm; size: number }) {
  const { part, label, luminance, onEnlarge } = props
  const enlarge = t('Enlarge {label}', { label })
  const isBeside = form === 'beside'
  const isRow = form === 'row'
  // Its slider is only beside the large wheel then.
  const brightness =
    form !== 'full' && luminance !== 0
      ? `${t('Brightness')} ${formatSigned(Math.round(luminance * 100))}`
      : undefined
  return (
    <div
      role="group"
      aria-label={label}
      className={`min-w-0 ${isBeside ? 'flex items-center justify-center gap-1' : ''}`}
    >
      <div className={isBeside ? 'flex-shrink-0' : 'mx-auto'} style={{ width: size }}>
        <Wheel {...props} />
      </div>
      <div
        className={`wide-bar flex items-center ${
          isBeside
            ? 'min-w-18 flex-shrink-0 flex-col'
            : `mt-1 ${isRow ? 'justify-center' : 'flex-wrap justify-between'}`
        }`}
      >
        <button
          type="button"
          data-part={part}
          aria-label={enlarge}
          aria-description={brightness}
          title={brightness ? `${enlarge} (${brightness})` : enlarge}
          onClick={() => onEnlarge(part)}
          className={`btn btn--plain btn--compact relative gap-1 px-1 ${form === 'full' ? '' : 'text-caption'} ${
            // A long name may be a little wider than its wheel: those next to it are short.
            isRow
              ? 'max-w-none flex-shrink-0'
              : isBeside
                ? ''
                : form === 'full'
                  ? '-ml-1 max-w-full'
                  : '-ml-1 max-w-none'
          }`}
        >
          <span className="truncate">{label}</span>
          {brightness ? (
            <span
              aria-hidden="true"
              className="absolute right-0 top-1 h-1.5 w-1.5 rounded-full bg-primary"
            />
          ) : form !== 'full' ? null : (
            <EnlargeIcon className="h-4 w-4 flex-shrink-0 text-text-muted" />
          )}
        </button>
        {isRow ? null : <ResetWheel {...props} />}
      </div>
      {form === 'full' ? <Brightness {...props} /> : null}
    </div>
  )
})

/** In the place of the four small ones. */
function LargeWheel({ layout, ...props }: WheelProps & { layout: WheelLayout['large'] }) {
  const { part, label, hue, saturation, disabled, onChange, onEnlarge } = props
  const back = useRef<HTMLButtonElement | null>(null)
  const block = useRef<HTMLDivElement | null>(null)
  useBack(true, () => onEnlarge(null))
  useLayoutEffect(() => {
    back.current?.focus({ preventScroll: true })
    // Only as far as needed: on a phone, a part may lie outside of what is in sight.
    block.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  const isLow = layout.controls === 'low'
  const isBeside = isLow || layout.controls === 'beside'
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
      ref={block}
      role="group"
      aria-label={label}
      // The mark stands out of the wheel at its edge.
      className={`${isLow ? 'scroll-my-px' : 'scroll-my-3'} [grid-area:1/1] ${isBeside ? 'flex items-center gap-3' : ''}`}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        // It would also leave the photo.
        event.stopPropagation()
        onEnlarge(null)
      }}
    >
      <div className={isBeside ? 'flex-shrink-0' : 'mx-auto'} style={{ width: layout.wheel }}>
        <Wheel {...props} />
      </div>
      <div className="min-w-0 flex-1">
        {isBeside && !isLow ? <p className="text-footnote font-semibold">{label}</p> : null}
        <div className={`wide-bar flex items-center gap-1 ${isBeside ? '' : 'mt-1 flex-wrap'}`}>
          {isBeside && !isLow ? null : (
            <span className="min-w-0 flex-auto truncate text-footnote font-semibold">{label}</span>
          )}
          <button
            ref={back}
            type="button"
            onClick={() => onEnlarge(null)}
            aria-label={isLow ? t('All wheels') : undefined}
            title={isLow ? t('All wheels') : undefined}
            className={
              isLow
                ? 'icon-button icon-button--plain'
                : `btn btn--plain btn--compact gap-1.5 px-2 ${isBeside ? '-ml-2 mr-auto' : ''}`
            }
          >
            <AllFourIcon className="h-4 w-4 flex-shrink-0 text-text-muted" />
            {isLow ? null : t('All wheels')}
          </button>
          <ResetWheel {...props} />
        </div>
        <div className="flex justify-between gap-2 text-xs font-medium">
          {numbers.map(({ name, text, changed, set }) => (
            <span
              key={name}
              className={`flex min-w-0 ${
                isLow
                  ? 'h-7 items-center gap-1 pointer-coarse:h-13 pointer-coarse:flex-col pointer-coarse:items-start pointer-coarse:gap-0 [&>input]:w-11 pointer-coarse:[&>button]:-ml-2 pointer-coarse:[&>button]:min-w-11 pointer-coarse:[&>button]:text-left'
                  : isBeside
                    ? 'h-13 flex-col items-start [&>button]:-ml-2 [&>button]:min-w-11 [&>button]:text-left'
                    : 'h-8 items-center gap-2 pointer-coarse:h-11'
              }`}
            >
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
  const [measured, layout] = useWheelLayout()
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
        <div
          ref={measured}
          className="grid [&>*]:min-w-0"
          // The room of the larger one is always there, so nothing below it moves.
          style={{ minHeight: layout.large.height }}
        >
          <div
            ref={all}
            aria-hidden={enlarged ? true : undefined}
            className={`grid content-start gap-3 [grid-area:1/1] ${
              layout.form === 'row' ? 'grid-cols-4' : 'grid-cols-2'
            } ${enlarged ? 'invisible' : ''}`}
          >
            {PARTS.map((entry) => (
              <SmallWheel
                key={entry.value}
                {...wheelProps(entry)}
                form={layout.form}
                size={layout.small}
              />
            ))}
            {layout.form === 'full' ? null : (
              <p className="field-hint col-span-full">
                {t('Press a name for brightness and exact numbers.')}
              </p>
            )}
          </div>
          {enlarged ? <LargeWheel {...wheelProps(enlarged)} layout={layout.large} /> : null}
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
