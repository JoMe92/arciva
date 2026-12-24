import React, { useRef, useState } from 'react'

export type SliderEvents = Pick<
  React.DOMAttributes<HTMLElement>,
  'onPointerDown' | 'onPointerUp' | 'onPointerCancel' | 'onBlur'
>

export type SliderControlProps = SliderEvents & {
  label: string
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
  ['data-testid']?: string
}

export const formatSigned = (value: number, digits = 0) => {
  const text = Math.abs(value).toFixed(digits)
  if (Number(text) === 0) return text
  return `${value > 0 ? '+' : '−'}${text}`
}

/** Accepts both signs for minus, and a comma as in German. */
export const parseNumber = (text: string) => {
  const cleaned = text.trim().replace(/^[−–]/, '-').replace(',', '.')
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned) ? Number(cleaned) : null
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
function ValueField({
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
        aria-label={`${label} value`}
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
        className="h-7 w-20 rounded-md border border-border-strong bg-surface px-2 text-right text-base tabular-nums text-text lg:text-xs"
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
      aria-label={`${label} ${text}, enter a number`}
      title="Enter a number"
      className={`touch-compact -mr-2 h-full rounded-full px-2 tabular-nums ${
        changed ? 'font-semibold text-text' : 'text-text-muted'
      } enabled:hover:bg-[var(--surface-muted,#F3EBDD)]`}
    >
      {text}
    </button>
  )
}

export function SliderControl({
  label,
  value,
  min,
  max,
  center = min < 0 ? 0 : undefined,
  initial = center ?? min,
  steps,
  disabled,
  onChange,
  format,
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
  const text = format ? format(value) : centered ? formatSigned(position) : position.toFixed(0)
  const changed = Math.abs(value - initial) > 1e-3

  const enteredValue = (shown: number) =>
    format
      ? Number(valueShownAs(shown, min, max, format).toFixed(4))
      : valueAt(Math.max(low, Math.min(shown, 100)))

  const percent = (at: number) => `${(100 * (at - low)) / (100 - low)}%`
  const from = percent(Math.min(position, 0))
  const to = percent(Math.max(position, 0))
  const rest = 'var(--border,#EDE1C6)'
  const filled = 'var(--focus-ring,#1A73E8)'

  return (
    <div>
      <div className="flex h-8 items-center justify-between text-xs">
        <span className="font-medium text-[var(--text,#1F1E1B)]">{label}</span>
        <span className="flex h-full items-center">
          {changed ? (
            <button
              type="button"
              onClick={() => onChange(initial)}
              disabled={disabled}
              aria-label={`Reset ${label}`}
              title="Reset"
              className="touch-compact flex h-full items-center rounded-full px-2 text-text-muted hover:bg-[var(--surface-muted,#F3EBDD)]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
              </svg>
            </button>
          ) : null}
          <ValueField
            label={label}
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
            className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-l border-dashed border-[var(--border-strong,#C8BFAF)]"
            aria-hidden="true"
          />
        ) : null}
        <input
          type="range"
          min={low}
          max={100}
          step={(100 - low) / (steps ?? 100 - low)}
          value={position}
          disabled={disabled}
          onChange={(event) => onChange(valueAt(Number(event.target.value)))}
          onDoubleClick={() => onChange(initial)}
          aria-label={label}
          aria-valuetext={text}
          data-testid={testId}
          className="block h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--border,#EDE1C6)] accent-[var(--focus-ring,#1A73E8)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,#1A73E8)] focus-visible:ring-offset-2"
          style={{
            backgroundImage: `linear-gradient(90deg, ${rest} ${from}, ${filled} ${from}, ${filled} ${to}, ${rest} ${to})`,
          }}
          {...events}
          onPointerUp={(event) => {
            events.onPointerUp?.(event)
            // Afterwards, the arrow keys belong to the photos again and do not change this
            // value unnoticed. Whoever comes with the Tab key keeps them.
            event.currentTarget.blur()
          }}
        />
      </div>
    </div>
  )
}
