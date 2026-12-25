import { rich, t } from '../../shared/i18n'
const NIGHT = '22:00-07:00'

type Props = {
  /** Such as "22:00-07:00". Null for all hours. */
  hours: string | null
  disabled: boolean
  onChange: (hours: string | null) => void
}

/** When this computer helps, for example only at night. */
export default function HelpingHours({ hours, disabled, onChange }: Props) {
  const times = (hours ?? NIGHT).split('-')
  const save = (index: number, value: string) => {
    const next = times.map((time, number) => (number === index ? value : time))
    // An empty field, or a period without length.
    if (value && value !== times[index] && next[0] !== next[1]) onChange(next.join('-'))
  }
  return (
    <div className="py-2">
      <label className="flex min-h-control cursor-pointer items-center justify-between gap-4 text-body">
        <span>
          {rich(
            'Only at certain hours<0>Leaves the computer to you for the rest of the day. The server does the work itself then.</0>',
            [<span className="field-hint block" />]
          )}
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          disabled={disabled}
          checked={hours !== null}
          onChange={(event) => onChange(event.target.checked ? NIGHT : null)}
        />
      </label>
      {hours === null ? null : (
        <div className="mt-2 grid max-w-xs grid-cols-2 gap-3">
          {[t('From'), t('Until')].map((name, index) => (
            <label key={name} className="field-label">
              {name}
              <input
                // Shows what was saved, also if the typed one was not accepted.
                key={hours}
                type="time"
                className="field"
                disabled={disabled}
                defaultValue={times[index]}
                onBlur={(event) => save(index, event.target.value)}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
