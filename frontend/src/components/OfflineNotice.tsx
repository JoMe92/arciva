import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { me } from '../shared/api/auth'
import { expectChanges } from '../shared/hooks/useChanges'
import {
  isConnected,
  mayBeKept,
  OFFLINE_KEY,
  refreshProject,
  subscribeConnection,
} from '../shared/offline'
import { onOutboxEvent, sendNow } from '../shared/saving/outbox'
import { useSomeNeedServer } from '../shared/photoPlaces'
import { useOutbox } from '../shared/saving/useOutbox'
import { CloudIcon } from '../shared/icons/CloudIcon'
import { t } from '../shared/i18n'
import { useMobileData } from '../shared/mobileData'
import { useAnyServerGap } from '../shared/serverGaps'

const ASK_AGAIN_MS = 15_000
const REFRESH_AFTER_MS = 10_000

/**
 * Loads what is on the page again, as it may come from the phone. Changes of the library come
 * one by one, so its long lists are only loaded again if they do come from there.
 */
function refreshAll(queryClient: QueryClient) {
  void queryClient.invalidateQueries({
    predicate: ({ queryKey, state }) =>
      queryKey[0] !== 'imagehub-assets' ||
      !state.data ||
      state.isInvalidated ||
      mayBeKept(state.dataUpdatedAt),
  })
  expectChanges()
}

/** Says that photos come from the phone, and brings everything up to date afterwards. */
export default function OfflineNotice() {
  const queryClient = useQueryClient()
  const connected = useSyncExternalStore(subscribeConnection, isConnected)
  const { waiting } = useOutbox()
  const someNeedServer = useSomeNeedServer()
  const someMissing = useAnyServerGap()
  // The connection is there, but the user does not want to pay for it.
  const isChoice = useMobileData()?.reason === 'choice'

  const wasConnected = useRef(true)
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: OFFLINE_KEY })
    // First the edits: answers from before them would bring back what they have changed.
    if (connected && !wasConnected.current) void sendNow().then(() => refreshAll(queryClient))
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
      className="beside-agent pointer-events-none fixed inset-x-4 bottom-[calc(4.75rem+var(--safe-bottom))] z-(--layer-popover) mx-auto w-fit max-w-full rounded-card border border-border bg-surface px-4 py-1.5 text-center text-footnote text-text shadow-lg short:bottom-3 lg:bottom-4"
    >
      {isChoice
        ? waiting
          ? t('Mobile data is off for Arciva. Your changes wait for Wi-Fi.')
          : t('Mobile data is off for Arciva. You see what is on this phone.')
        : waiting
          ? t('No connection. Your changes are sent later.')
          : t('No connection. You see what is on this phone.')}
      {someMissing ? (
        <span className="block text-text-muted">
          {t('Photos and projects of your server are missing until it can be reached.')}
        </span>
      ) : null}
      {someNeedServer ? (
        <span className="flex items-center justify-center gap-1 text-text-muted">
          <CloudIcon className="h-4 w-4" />
          {t('Opens only with the server')}
        </span>
      ) : null}
    </div>
  )
}
