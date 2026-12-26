import SwitchRow from '../../components/SwitchRow'
import { t } from '../../shared/i18n'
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
      <SwitchRow
        label={t('Only at certain hours')}
        hint={t(
          'Leaves the computer to you for the rest of the day. The server does the work itself then.'
        )}
        checked={hours !== null}
        disabled={disabled}
        onChange={(on) => onChange(on ? NIGHT : null)}
      />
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
