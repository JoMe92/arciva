import React, { useId, useRef, useState } from 'react'

/** A name that is changed in its place. Enter and leaving it save, Escape does not. */
export function NameField({
  name,
  label,
  onDone,
}: {
  name: string
  label: string
  /** Null if nothing is to change. If it fails, the field stays with what was typed, and says why. */
  onDone: (name: string | null) => void | Promise<void>
}) {
  const id = useId()
  const [error, setError] = useState<string | null>(null)
  const doneRef = useRef(false)
  const finish = async (value: string | null) => {
    if (doneRef.current) return
    doneRef.current = true
    try {
      await onDone(value?.trim().slice(0, 60) || null)
    } catch (reason) {
      doneRef.current = false
      setError((reason as Error).message)
    }
  }
  return (
    <span className="mx-1 min-w-0 flex-1">
      <input
        autoFocus
        type="text"
        defaultValue={name}
        maxLength={60}
        enterKeyHint="done"
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id : undefined}
        onFocus={(event) => event.target.select()}
        onChange={() => setError(null)}
        // What was refused is not tried again without a change.
        onBlur={(event) => (error ? undefined : void finish(event.target.value))}
        onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'Enter') void finish(event.currentTarget.value)
          else if (event.key === 'Escape') void finish(null)
          else return
          event.stopPropagation()
        }}
        className="field w-full"
      />
      {error ? (
        <span id={id} role="alert" className="block px-1 py-1 text-caption text-danger">
          {error}
        </span>
      ) : null}
    </span>
  )
}
