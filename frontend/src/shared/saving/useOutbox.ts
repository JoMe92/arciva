import { useEffect, useSyncExternalStore } from 'react'
import { onOutboxEvent, outboxState, subscribeOutbox, type OutboxEvent } from './outbox'

export const useOutbox = () => useSyncExternalStore(subscribeOutbox, outboxState)

/** What became of changes that were sent. `listener` has to be stable. */
export function useOutboxEvents(listener: (event: OutboxEvent) => void) {
  useEffect(() => onOutboxEvent(listener), [listener])
}
