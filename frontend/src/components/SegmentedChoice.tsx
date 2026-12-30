import { useId } from 'react'
import { t } from '../shared/i18n'
import { leaveChoice } from '../shared/keyboard'

type SegmentedChoiceProps<T extends string> = {
  /** Name of the group. Without one, a legend around it has to say it. */
  label?: string
  /** Shows the label above, as that of a field. */
  labelled?: boolean
  name: string
  /** `changed` marks what differs from its start. */
  options: { value: T; label: string; disabled?: boolean; changed?: boolean }[]
  value: T
  disabled?: boolean
  /** On a photo or the dark ground around it, with the colours of `.btn--photo`. */
  onPhoto?: boolean
  /** For more than three names: they go on below when the text is large. */
  wraps?: boolean
  onChange: (value: T) => void
}

const LOOK = {
  page: {
    group: 'segments grid max-w-sm auto-cols-fr grid-flow-col p-1',
    choice: 'segment',
  },
  photo: {
    group: 'inline-grid auto-cols-fr grid-flow-col rounded-full bg-photo-control',
    choice:
      'min-w-control rounded-full px-3 tabular-nums text-on-photo has-checked:bg-on-photo has-checked:font-semibold has-checked:text-photo-backdrop has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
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
  wraps = false,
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
      className={wraps ? 'segments flex max-w-sm flex-wrap rounded-[1.75rem] p-1' : look.group}
    >
      {options.map(({ value, label: text, disabled: off = false, changed }) => (
        <label
          key={value}
          onClick={leaveChoice}
          className={`relative flex ${wraps ? 'min-h-control min-w-control flex-auto px-2' : 'h-control'} cursor-pointer items-center justify-center text-center text-body leading-tight has-disabled:cursor-default has-disabled:opacity-50 ${look.choice}`}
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
          {changed ? ' ' : null}
          {changed ? (
            <span
              role="img"
              aria-label={t('changed')}
              className="ml-1 h-1.5 w-1.5 rounded-full bg-current"
            />
          ) : null}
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
