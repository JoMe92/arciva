import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { me } from '../shared/api/auth'
import { isConnected, OFFLINE_KEY, refreshProject, subscribeConnection } from '../shared/offline'
import { onOutboxEvent, sendNow } from '../shared/saving/outbox'
import { useOutbox } from '../shared/saving/useOutbox'

const ASK_AGAIN_MS = 15_000
const REFRESH_AFTER_MS = 10_000

/** Says that photos come from the phone, and brings everything up to date afterwards. */
export default function OfflineNotice() {
  const queryClient = useQueryClient()
  const connected = useSyncExternalStore(subscribeConnection, isConnected)
  const { waiting } = useOutbox()

  const wasConnected = useRef(true)
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: OFFLINE_KEY })
    if (connected && !wasConnected.current) {
      void sendNow()
      // Everything on the page may come from the phone.
      void queryClient.invalidateQueries()
    }
    wasConnected.current = connected
    if (connected) return
    // The app notices with any question that the server is back.
    const timer = setInterval(() => void me().catch(() => undefined), ASK_AGAIN_MS)
    return () => clearInterval(timer)
  }, [connected, queryClient])

  useEffect(() => {
    const changed = new Set<string>()
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = onOutboxEvent((event) => {
      if (event.type !== 'saved') return
      changed.add(event.projectId)
      clearTimeout(timer)
      timer = setTimeout(() => {
        changed.forEach((project) => void refreshProject(project))
        changed.clear()
      }, REFRESH_AFTER_MS)
    })
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [])

  if (connected) return null
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-[4.75rem] z-[70] mx-auto w-fit max-w-full rounded-full border border-border bg-surface px-4 py-1.5 text-center text-footnote text-text shadow-lg short:bottom-3 lg:bottom-4"
    >
      No connection. {waiting ? 'Your changes are sent later.' : 'You see what is on this phone.'}
    </div>
  )
}
