type SegmentedChoiceProps<T extends string> = {
  /** Name of the group for assistive technology, unless a legend says it. */
  label?: string
  name: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}

/** A few choices side by side, large enough for a thumb. */
export default function SegmentedChoice<T extends string>({
  label,
  name,
  options,
  value: chosen,
  onChange,
}: SegmentedChoiceProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid max-w-sm auto-cols-fr grid-flow-col rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface-subtle,#FBF7EF)] p-1"
    >
      {options.map(({ value, label: text }) => (
        <label
          key={value}
          className="flex h-11 cursor-pointer items-center justify-center rounded-full text-[14px] text-[var(--text-muted,#6B645B)] has-checked:bg-[var(--primary,#A56A4A)] has-checked:font-semibold has-checked:text-[var(--primary-contrast,#FFFFFF)] has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--focus-ring,#C78772)]"
        >
          <input
            type="radio"
            name={name}
            value={value}
            checked={chosen === value}
            onChange={() => onChange(value)}
            className="sr-only"
          />
          {text}
        </label>
      ))}
    </div>
  )
}
