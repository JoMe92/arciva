import { useId, type ReactNode } from 'react'

/** What the `input`, `select` or `textarea` of a field needs: `<input {...field} />`. */
export type FieldControl = {
  id: string
  className: 'field'
  'aria-invalid'?: true
  'aria-describedby'?: string
}

/**
 * One value to write or to choose: the label above it, the control, and below it a hint
 * and what is wrong. Both are read together with the control.
 */
export default function Field({
  label,
  hint,
  error,
  children,
}: {
  label: ReactNode
  /** One sentence that helps to fill it in. */
  hint?: ReactNode
  /** What is wrong with this value, and what to do. */
  error?: ReactNode
  children: (field: FieldControl) => ReactNode
}) {
  const id = useId()
  const texts = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ')
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="mt-1">
        {children({
          id,
          className: 'field',
          'aria-invalid': error ? true : undefined,
          'aria-describedby': texts || undefined,
        })}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="field-error">
          {error}
        </p>
      ) : null}
    </div>
  )
}
