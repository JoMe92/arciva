import { useId, type ReactNode } from 'react'

/**
 * Turns on something that works at once. The label is on the left, the switch
 * at the right end of the row, and what it means is the second line.
 */
export default function SwitchRow({
  label,
  hint,
  error,
  checked,
  disabled,
  onChange,
}: {
  /** Names what is on, not the state. */
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  const described = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ')
  return (
    <div>
      <label className="flex min-h-control cursor-pointer items-center justify-between gap-4 py-1.5 text-body">
        <span className="min-w-0">
          <span id={`${id}-label`} className="block">
            {label}
          </span>
          {hint ? (
            <span id={`${id}-hint`} className="block text-caption text-text-muted">
              {hint}
            </span>
          ) : null}
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          // The second line is the description, not a part of the name.
          aria-labelledby={`${id}-label`}
          aria-describedby={described || undefined}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
      </label>
      {error ? (
        <p id={`${id}-error`} role="alert" className="field-error">
          {error}
        </p>
      ) : null}
    </div>
  )
}
