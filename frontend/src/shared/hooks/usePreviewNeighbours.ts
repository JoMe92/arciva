import { useContext, useEffect, useSyncExternalStore } from 'react'
import { connection, limitedConnection } from '../imageConnection'
import { mayLoadAhead, onMobileData } from '../mobileData'
import { ImageHistory } from '../recentImages'

function watch(listener: () => void) {
  const net = connection()
  const stop = onMobileData(listener)
  document.addEventListener('visibilitychange', listener)
  net?.addEventListener?.('change', listener)
  return () => {
    stop()
    document.removeEventListener('visibilitychange', listener)
    net?.removeEventListener?.('change', listener)
  }
}

function mayPreload() {
  return !document.hidden && !limitedConnection() && mayLoadAhead()
}

/** Only after the open photo, and only the two reachable with one swipe. */
export function usePreviewNeighbours(
  loaded: boolean,
  next?: string | null,
  previous?: string | null
) {
  const history = useContext(ImageHistory)
  const allowed = useSyncExternalStore(watch, mayPreload)
  useEffect(() => {
    if (!loaded || !allowed) return
    const endNext = next && history.preload(next)
    const endPrevious = previous && history.preload(previous)
    return () => {
      if (endNext) endNext()
      if (endPrevious) endPrevious()
    }
  }, [loaded, allowed, history, next, previous])
}
