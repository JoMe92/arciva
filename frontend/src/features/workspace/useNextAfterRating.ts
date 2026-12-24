import { useCallback, useState } from 'react'

const KEY = 'workspace-next-after-rating'

function read() {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Whether a rating opens the next photo. This device remembers it. */
export function useNextAfterRating() {
  const [on, setOn] = useState(read)
  const change = useCallback((next: boolean) => {
    setOn(next)
    try {
      window.localStorage.setItem(KEY, next ? '1' : '0')
    } catch {
      // It is off the next time.
    }
  }, [])
  return [on, change] as const
}
