import { useCallback, useState } from 'react'

const KEY = 'workspace-photo-aids'

export type PhotoAids = { histogram: boolean; clipping: boolean }

function read(): PhotoAids {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null')
    return { histogram: Boolean(saved?.histogram), clipping: Boolean(saved?.clipping) }
  } catch {
    return { histogram: false, clipping: false }
  }
}

/** Whether the histogram and the warning are shown. This device remembers it. */
export function usePhotoAids() {
  const [aids, setAids] = useState(read)
  const toggle = useCallback((aid: keyof PhotoAids) => {
    setAids((prev) => {
      const next = { ...prev, [aid]: !prev[aid] }
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // They are off the next time.
      }
      return next
    })
  }, [])
  return { aids, toggle }
}
