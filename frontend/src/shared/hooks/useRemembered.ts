import { useCallback, useState } from 'react'

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

/** A choice between a few values, which this device keeps for the next time. */
export function useRemembered<T extends string>(key: string, values: readonly T[], initial: T) {
  const [value, setValue] = useState<T>(() => {
    const saved = read(key)
    return values.find((known) => known === saved) ?? initial
  })
  const change = useCallback(
    (next: T) => {
      setValue(next)
      try {
        window.localStorage.setItem(key, next)
      } catch {
        // It is the first one again the next time.
      }
    },
    [key]
  )
  return [value, change] as const
}
