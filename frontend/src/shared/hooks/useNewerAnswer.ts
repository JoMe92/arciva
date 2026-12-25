import { useEffect, useRef } from 'react'
import { NEWER_ANSWER } from '../api/early'

/** Calls `reload` if the server knows something newer than the kept answer that is shown. */
export function useNewerAnswer(path: string, reload: () => void) {
  const latest = useRef(reload)
  useEffect(() => {
    latest.current = reload
  })
  useEffect(() => {
    const onNewer = (event: Event) => {
      if ((event as CustomEvent<string>).detail === path) latest.current()
    }
    window.addEventListener(NEWER_ANSWER, onNewer)
    return () => window.removeEventListener(NEWER_ANSWER, onNewer)
  }, [path])
}
