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
import { t } from '../../shared/i18n'
import { formatPercent } from '../../shared/format'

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
    onError: (error) =>
      notify(t('The project could not be loaded. {message}', { message: error.message })),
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
        ? t('The project is removed from this phone. Nothing changes on the server.')
        : t('The project is loaded onto this phone. Keep Arciva open until it is done.')
    )
  }, [isKept, mutate, notify, projectId])

  if (!data || !projectId) return undefined
  const missing = kept && kept.here < kept.pictures
  return {
    label: !kept
      ? t('Keep on this phone')
      : missing
        ? t('Remove from this phone ({value} loaded)', {
            value: formatPercent(kept.here / kept.pictures),
          })
        : t('Remove from this phone'),
    disabled: isPending || (!kept && !data.connected),
    onSelect: toggle,
  }
}
