import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchProcessingState, type DamagedPhoto } from '../../shared/api/processing'

const SEEN_KEY = 'arciva:seen-broken-photos'
const listeners = new Set<() => void>()

const stored = () => localStorage.getItem(SEEN_KEY) ?? '[]'
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const parse = (text: string): string[] => {
  try {
    return JSON.parse(text)
  } catch {
    return []
  }
}

const NONE: DamagedPhoto[] = []

/**
 * Photos of the last days whose files could not be read, until the user has closed the news.
 *
 * They stay after a reload: the only other copy may be on a memory card that is erased next.
 */
export function useDamagedPhotos() {
  // `ImportStatus` asks for it.
  const { data } = useQuery({
    queryKey: ['processing-state'],
    queryFn: fetchProcessingState,
    enabled: false,
  })
  const all = data?.broken ?? NONE
  const seen = useSyncExternalStore(subscribe, stored)
  const photos = useMemo(() => {
    const known = new Set(parse(seen))
    return all.filter(({ asset_id }) => !known.has(asset_id))
  }, [all, seen])
  const close = useCallback(() => {
    localStorage.setItem(SEEN_KEY, JSON.stringify(all.map(({ asset_id }) => asset_id)))
    listeners.forEach((listener) => listener())
  }, [all])
  return { photos, waiting: (data?.waiting ?? 0) > 0, close }
}
