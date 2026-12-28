import React, { useRef } from 'react'

/** A name that is changed in its place. Enter and leaving it save, Escape does not. */
export function NameField({
  name,
  label,
  onDone,
}: {
  name: string
  label: string
  /** Null if nothing is to change. */
  onDone: (name: string | null) => void
}) {
  const doneRef = useRef(false)
  const finish = (value: string | null) => {
    if (doneRef.current) return
    doneRef.current = true
    onDone(value?.trim().slice(0, 60) || null)
  }
  return (
    <input
      autoFocus
      type="text"
      defaultValue={name}
      maxLength={60}
      enterKeyHint="done"
      aria-label={label}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => finish(event.target.value)}
      onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') finish(event.currentTarget.value)
        else if (event.key === 'Escape') finish(null)
        else return
        event.stopPropagation()
      }}
      className="field mx-1 min-w-0 flex-1"
    />
  )
}
