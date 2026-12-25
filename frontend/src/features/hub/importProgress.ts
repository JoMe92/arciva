import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchProcessingState } from '../../shared/api/processing'
import { useImporting, type Halt } from './importPhotos'

const CHECK_MS = 3000

/** What the server still has to do. All places that show it share the same answer. */
export function useServerState() {
  const importing = useImporting()
  return useQuery({
    queryKey: ['processing-state'],
    queryFn: fetchProcessingState,
    refetchInterval: (query) =>
      importing || query.state.data?.waiting || query.state.data?.uploading ? CHECK_MS : false,
  })
}

export const useServerQueue = () => useServerState().data

let queueOpen = false
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Kept outside of the pages, as the button that opens it is gone once photos are there. */
export function showQueue(open: boolean) {
  queueOpen = open
  listeners.forEach((listener) => listener())
}

export const useQueueOpen = () => useSyncExternalStore(subscribe, () => queueOpen)

export const haltText = ({ by, reason }: Halt) =>
  by === 'user'
    ? 'Paused. The photos wait until you go on.'
    : by === 'connection'
      ? 'The server does not answer. The import goes on by itself once it does.'
      : `${reason ?? 'The server takes no more photos.'} The other photos wait until you go on.`
