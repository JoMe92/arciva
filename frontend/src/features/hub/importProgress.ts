import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchProcessingState, PROCESSING_KEY } from '../../shared/api/processing'
import type { Halt } from './importPhotos'
import { t } from '../../shared/i18n'
import { whyHeldBack } from '../phone/whyHeldBack'

/**
 * What the server still has to do. All places that show it share the same answer.
 *
 * This only asks for the first one. The others come with the changes of the library, see
 * `LibraryUpdates`.
 */
export const useServerState = () =>
  useQuery({ queryKey: PROCESSING_KEY, queryFn: fetchProcessingState })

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

export const haltText = ({ by, reason, data }: Halt) =>
  by === 'data'
    ? t('{value} The photos wait for Wi-Fi and then go on by themselves.', {
        value: whyHeldBack(data ?? null, 'files'),
      })
    : by === 'user'
      ? t('Paused. The photos wait until you go on.')
      : by === 'connection'
        ? t('The server does not answer. The import goes on by itself once it does.')
        : t('{value} The other photos wait until you go on.', {
            value: reason ?? t('The server takes no more photos.'),
          })

const SHOWN_NAMES = 3

/** The first ones of those that failed. */
export const namesOf = (failed: { name: string }[]) => {
  const names = failed
    .slice(0, SHOWN_NAMES)
    .map(({ name }) => name)
    .join(', ')
  const more = failed.length - SHOWN_NAMES
  return more > 0 ? `${names} ${t('and {value} more', { value: more })}` : names
}
