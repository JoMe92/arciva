import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  onSync,
  otherLibraries,
  photosInState,
  replacedPhotos,
  useLibraryOpen,
  waitingChanges,
} from '../../shared/library'
import { needsServer } from '../../shared/native'

const KEY = 'phone-library'

/** What the user can decide, for the news above the page and for "This phone". */
export const usePhoneQuestions = () =>
  useQuery({
    queryKey: [KEY, 'questions'],
    queryFn: async () => ({ replaced: await replacedPhotos(), libraries: await otherLibraries() }),
    enabled: useLibraryOpen(),
    refetchInterval: 60_000,
  })

/** What waits on this phone, and the photos that have left its lists. */
export function usePhoneLeftovers() {
  const queryClient = useQueryClient()
  useEffect(
    () => onSync(() => void queryClient.invalidateQueries({ queryKey: [KEY] })),
    [queryClient]
  )
  return useQuery({
    queryKey: [KEY, 'leftovers'],
    queryFn: async () => ({
      // Without a server, they wait for nothing.
      waiting: needsServer() ? [] : await waitingChanges(),
      gone: await photosInState('gone'),
      trashed: await photosInState('trashed'),
      deleted: await photosInState('deleted'),
      removed: await photosInState('removed'),
    }),
    enabled: useLibraryOpen(),
    refetchInterval: 10_000,
  })
}

/** Changes the local library, and shows everywhere what is in it now. */
export function useLibraryAction<T = void, R = unknown>(action: (value: T) => Promise<R>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: action,
    onSettled: () =>
      queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          /^(phone-library|imagehub-|projects?$|asset-detail)/.test(String(queryKey[0])),
      }),
  })
}
