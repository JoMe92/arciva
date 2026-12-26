import { useId } from 'react'

type SegmentedChoiceProps<T extends string> = {
  /** Name of the group. Without one, a legend around it has to say it. */
  label?: string
  /** Shows the label above, as that of a field. */
  labelled?: boolean
  name: string
  options: { value: T; label: string; disabled?: boolean }[]
  value: T
  disabled?: boolean
  /** On a photo or the dark ground around it, with the colours of `.btn--photo`. */
  onPhoto?: boolean
  onChange: (value: T) => void
}

const LOOK = {
  page: {
    group: 'grid max-w-sm auto-cols-fr grid-flow-col border border-border bg-surface-subtle p-1',
    choice:
      'text-text-muted has-checked:bg-primary has-checked:font-semibold has-checked:text-primary-contrast',
  },
  photo: {
    group: 'inline-grid auto-cols-fr grid-flow-col bg-photo-control',
    choice:
      'min-w-control px-3 tabular-nums text-on-photo has-checked:bg-on-photo has-checked:font-semibold has-checked:text-photo-backdrop',
  },
}

/** A few choices side by side, large enough for a thumb. */
export default function SegmentedChoice<T extends string>({
  label,
  labelled = false,
  name,
  options,
  value: chosen,
  disabled = false,
  onPhoto = false,
  onChange,
}: SegmentedChoiceProps<T>) {
  const id = useId()
  const look = LOOK[onPhoto ? 'photo' : 'page']
  const group = (
    <div
      role="radiogroup"
      aria-label={labelled ? undefined : label}
      aria-labelledby={labelled ? id : undefined}
      aria-disabled={disabled || undefined}
      className={`${look.group} rounded-full`}
    >
      {options.map(({ value, label: text, disabled: off = false }) => (
        <label
          key={value}
          className={`flex h-control cursor-pointer items-center justify-center rounded-full text-center text-body leading-tight has-disabled:cursor-default has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${look.choice}`}
        >
          <input
            type="radio"
            name={name}
            value={value}
            checked={chosen === value}
            disabled={disabled || off}
            onChange={() => onChange(value)}
            className="sr-only"
          />
          {text}
        </label>
      ))}
    </div>
  )
  if (!labelled) return group
  return (
    <div>
      <p id={id} className="field-label mb-1">
        {label}
      </p>
      {group}
    </div>
  )
}
