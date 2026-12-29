import React, { useLayoutEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

/** Of any element, because the points of a curve are held like a slider. */
export type SliderEvents = Pick<
  React.DOMAttributes<Element>,
  'onPointerDown' | 'onPointerUp' | 'onPointerCancel' | 'onBlur'
>

export type SliderControlProps = SliderEvents & {
  label: string
  /** For screen readers, where several sliders have the same label. Contains the label. */
  spokenLabel?: string
  /** Keys to decrease and increase the value even when the slider has no focus. */
  shortcuts?: readonly [string, string]
  value: number
  min: number
  max: number
  /** The value in the middle of the slider. Without it, the slider starts at the left. */
  center?: number
  /** The value of a photo without edits. */
  initial?: number
  /** Number of steps from the left to the right end. */
  steps?: number
  disabled: boolean
  onChange: (value: number) => void
  /** By default 0 to 100, or -100 to 100 around the center. */
  format?: (value: number) => string
  /** Name, slider and value in one line, where the height is scarce. */
  inline?: boolean
  /** Between the label and the value. It has to be low enough for their line. */
  aside?: React.ReactNode
  ['data-testid']?: string
}

export const formatSigned = (value: number, digits = 0) => {
  const text = fixed(Math.abs(value), digits)
  if (numberIn(text) === 0) return text
  return `${value > 0 ? '+' : '−'}${text}`
}

/** The number in a text such as "−1.50 EV". Takes a comma as well. */
export function numberIn(text: string): number | null {
  const found = /^\s*([+−–-]?)\s*(\d+(?:[.,]\d*)?|[.,]\d+)/.exec(text)
  if (!found) return null
  const size = Number(found[2].replace(',', '.'))
  return found[1] && found[1] !== '+' ? -size : size
}

/** The value that is shown as this number, for scales that only their format knows. */
function valueShownAs(wanted: number, min: number, max: number, format: (value: number) => string) {
  const edge = (isBelow: (shown: number) => boolean) => {
    let [low, high] = [min, max]
    for (let step = 0; step < 40; step += 1) {
      const middle = (low + high) / 2
      if (isBelow(numberIn(format(middle)) ?? 0)) low = middle
      else high = middle
    }
    return (low + high) / 2
  }
  // A format rounds, so several values look the same. The one in the middle is meant.
  return (edge((shown) => shown < wanted) + edge((shown) => shown <= wanted)) / 2
}

/** The value of a slider, which a click turns into a field. */
export function ValueField({
  label,
  text,
  signed,
  changed,
  disabled,
  onEnter,
}: {
  label: string
  text: string
  signed: boolean
  changed: boolean
  disabled: boolean
  onEnter: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const closedByKey = useRef(false)
  const finish = (save: boolean) => {
    const value = save && draft !== null ? numberIn(draft) : null
    setDraft(null)
    if (value !== null && draft !== text) onEnter(value)
  }
  if (draft !== null)
    return (
      <input
        autoFocus
        value={draft}
        // The keyboard for numbers has no minus on some phones.
        inputMode={signed ? 'text' : 'decimal'}
        enterKeyHint="done"
        autoComplete="off"
        aria-label={t('{label} value', { label })}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (!closedByKey.current) finish(true)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return
          event.preventDefault()
          // Escape would also leave what lies around it.
          event.stopPropagation()
          closedByKey.current = true
          finish(event.key === 'Enter')
          requestAnimationFrame(() => buttonRef.current?.focus())
        }}
        className="h-7 w-20 rounded-md border border-field-border bg-surface px-2 text-right text-base tabular-nums text-text lg:text-xs"
      />
    )
  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={disabled}
      onClick={() => {
        closedByKey.current = false
        setDraft(text)
      }}
      aria-label={t('{label} {text}, enter a number', { label, text })}
      title={t('Enter a number')}
      className={`touch-compact -mr-2 h-full rounded-full px-2 text-right tabular-nums ${
        changed ? 'font-semibold text-text' : 'text-text-muted'
      } enabled:hover:bg-surface-muted`}
    >
      {text}
    </button>
  )
}

export function ResetIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
    </svg>
  )
}

/** With Shift, an arrow key moves a slider ten steps, with Alt a tenth of one. */
const ARROWS: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
}
/** Whole numbers, except for what was set with Alt. */
const digitsOf = (position: number) => (Number.isInteger(Number(position.toFixed(1))) ? 0 : 1)

export function SliderControl({
  label,
  spokenLabel = label,
  shortcuts,
  value,
  min,
  max,
  center = min < 0 ? 0 : undefined,
  initial = center ?? min,
  steps,
  disabled,
  onChange,
  format,
  inline = false,
  aside,
  'data-testid': testId,
  ...events
}: SliderControlProps) {
  const centered = center !== undefined
  const zero = center ?? min
  // Both halves may cover ranges of different size, so the slider has a scale of its own.
  const position =
    value < zero ? (100 * (value - zero)) / (zero - min) : (100 * (value - zero)) / (max - zero)
  const valueAt = (at: number) =>
    Number((zero + (at / 100) * (at < 0 ? zero - min : max - zero)).toFixed(4))
  const low = centered ? -100 : 0
  const text = format
    ? format(value)
    : centered
      ? formatSigned(position, digitsOf(position))
      : fixed(position, digitsOf(position))
  const changed = Math.abs(value - initial) > 1e-3

  const enteredValue = (shown: number) =>
    format
      ? Number(valueShownAs(shown, min, max, format).toFixed(4))
      : valueAt(Math.max(low, Math.min(shown, 100)))

  const step = (100 - low) / (steps ?? 100 - low)
  const moveTo = (at: number) => onChange(valueAt(Math.max(low, Math.min(at, 100))))
  /** Where the slider and the pointer were when Alt was pressed while dragging. */
  const fine = useRef<{ position: number; pointer: number } | null>(null)
  const altHeld = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  /** What the browser makes of the value, which it rounds to a step. */
  const rounded = useRef('')
  useLayoutEffect(() => {
    rounded.current = input.current!.value
  })

  const percent = (at: number) => `${(100 * (at - low)) / (100 - low)}%`
  const from = percent(Math.min(position, 0))
  const to = percent(Math.max(position, 0))
  const filled = 'var(--slider-fill)'
  const shortcutTitle = shortcuts ? `${label} (${shortcuts.join(' / ')})` : undefined

  return (
    <div className={inline ? 'slider-line' : undefined}>
      <div
        className={
          inline
            ? 'contents'
            : 'flex h-8 items-center justify-between text-xs pointer-coarse:h-control'
        }
      >
        <span className="min-w-0 truncate font-medium text-text" title={shortcutTitle ?? label}>
          {label}
        </span>
        {aside}
        <span className="slider-values flex h-full flex-shrink-0 items-center justify-end">
          {changed ? (
            <button
              type="button"
              onClick={() => onChange(initial)}
              disabled={disabled}
              aria-label={t('Reset {label}', { label: spokenLabel })}
              title={t('Reset')}
              className="flex h-full items-center justify-center rounded-full px-2 text-text-muted hover:bg-surface-muted"
            >
              <ResetIcon className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <ValueField
            label={spokenLabel}
            text={text}
            signed={centered}
            changed={changed}
            disabled={disabled}
            onEnter={(shown) => onChange(enteredValue(shown))}
          />
        </span>
      </div>
      <div className="relative">
        {centered ? (
          <span
            className="pointer-events-none absolute top-1/2 left-1/2 h-1.5 -translate-x-1/2 -translate-y-1/2 border-l border-dashed border-surface"
            aria-hidden="true"
          />
        ) : null}
        <input
          ref={input}
          type="range"
          min={low}
          max={100}
          step={step}
          value={position}
          disabled={disabled}
          onChange={(event) => {
            // Once released, the browser tells the value again as it has rounded it. That is no
            // movement, and would be saved as a second step to undo.
            if (event.nativeEvent.type === 'change' && event.target.value === rounded.current)
              return
            const pointer = Number(event.target.value)
            if (!altHeld.current) {
              fine.current = null
              return moveTo(pointer)
            }
            fine.current ??= { position, pointer }
            moveTo(fine.current.position + (pointer - fine.current.pointer) / 10)
          }}
          onDoubleClick={() => onChange(initial)}
          onPointerMove={(event) => {
            altHeld.current = event.altKey && event.buttons > 0
          }}
          onKeyDown={(event) => {
            altHeld.current = false
            const direction = ARROWS[event.key]
            if (!direction || !(event.shiftKey || event.altKey)) return
            event.preventDefault()
            moveTo(position + direction * step * (event.shiftKey ? 10 : 0.1))
          }}
          aria-label={spokenLabel}
          aria-keyshortcuts={shortcuts?.join(' ')}
          title={shortcutTitle}
          aria-valuetext={text}
          data-testid={testId}
          className="block h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slider-track accent-slider-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
          style={{
            backgroundImage: `linear-gradient(90deg, transparent ${from}, ${filled} ${from}, ${filled} ${to}, transparent ${to})`,
          }}
          {...events}
          onPointerUp={(event) => {
            events.onPointerUp?.(event)
            altHeld.current = false
            fine.current = null
            // Afterwards, the arrow keys belong to the photos again and do not change this
            // value unnoticed. Whoever comes with the Tab key keeps them.
            event.currentTarget.blur()
          }}
        />
      </div>
    </div>
  )
}
