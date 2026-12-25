import { useCallback, useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isNative } from '../../shared/native'
import type { PhotoOrder } from '../../shared/api/assets'
import {
  fetchOffline,
  forgetProject,
  isConnected,
  keepProject,
  OFFLINE_KEY,
  type OfflineStatus,
} from '../../shared/offline'

/** Keeps a project on the phone, and loads what is new whenever it is opened. */
export function useKeptProject(
  projectId: string | undefined,
  order: PhotoOrder,
  photosComplete: boolean,
  notify: (message: string) => void
) {
  const queryClient = useQueryClient()
  const { data } = useQuery({
    queryKey: OFFLINE_KEY,
    queryFn: fetchOffline,
    enabled: isNative(),
    refetchInterval: ({ state }) =>
      state.data?.projects.some(({ running }) => running) ? 2_000 : false,
  })
  const kept = data?.projects.find(({ id }) => id === projectId)
  const { mutate, isPending } = useMutation({
    mutationFn: async (keep: boolean) =>
      keep ? keepProject(projectId!, order) : forgetProject(projectId!),
    onSuccess: (status: OfflineStatus) => queryClient.setQueryData(OFFLINE_KEY, status),
    onError: (error) => notify(`The project could not be loaded. ${error.message}`),
  })

  const updated = useRef<string | null>(null)
  const isKept = Boolean(kept)
  useEffect(() => {
    if (!isKept || !projectId || !photosComplete || updated.current === projectId) return
    if (!isConnected()) return
    updated.current = projectId
    mutate(true)
  }, [isKept, mutate, photosComplete, projectId])

  const toggle = useCallback(() => {
    updated.current = projectId ?? null
    mutate(!isKept)
    notify(
      isKept
        ? 'The project is removed from this phone. Nothing changes on the server.'
        : 'The project is loaded onto this phone. Keep Arciva open until it is done.'
    )
  }, [isKept, mutate, notify, projectId])

  if (!data || !projectId) return undefined
  const missing = kept && kept.here < kept.pictures
  return {
    label: !kept
      ? 'Keep on this phone'
      : missing
        ? `Remove from this phone (${Math.floor((100 * kept.here) / kept.pictures)} % loaded)`
        : 'Remove from this phone',
    disabled: isPending || (!kept && !data.connected),
    onSelect: toggle,
  }
}
