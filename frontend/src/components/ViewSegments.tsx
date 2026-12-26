import { t } from '../shared/i18n'

/** Switches how something is shown, in a bar. Quieter than `SegmentedChoice`, which sets a value. */
export default function ViewSegments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: T; label: string; testId?: string; changed?: boolean }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="view-segments">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          data-testid={option.testId}
        >
          {option.label}
          {option.changed ? ' ' : null}
          {option.changed ? (
            <span
              role="img"
              aria-label={t('changed')}
              title={t('Changed')}
              className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full bg-primary align-middle"
            />
          ) : null}
        </button>
      ))}
    </div>
  )
}
