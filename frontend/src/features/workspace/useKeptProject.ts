import { useCallback, useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileData } from '../../shared/mobileData'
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
import { canDo } from '../../shared/library'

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
    enabled: isNative() && canDo('server'),
    refetchInterval: ({ state }) =>
      state.data?.projects.some(({ running }) => running) ? 2_000 : false,
  })
  const saving = useMobileData()?.state === 'saving'
  const kept = data?.projects.find(({ id }) => id === projectId)
  const { mutate, isPending } = useMutation({
    mutationFn: async (keep: 'all' | 'small' | false) =>
      keep ? keepProject(projectId!, order, keep === 'small') : forgetProject(projectId!),
    onSuccess: (status: OfflineStatus) => queryClient.setQueryData(OFFLINE_KEY, status),
    onError: (error) =>
      notify(t('The project could not be loaded. {message}', { message: error.message })),
  })

  const updated = useRef<string | null>(null)
  const isKept = Boolean(kept)
  const isSmall = Boolean(kept?.small)
  useEffect(() => {
    if (!isKept || !projectId || !photosComplete || updated.current === projectId) return
    if (!isConnected()) return
    updated.current = projectId
    mutate(isSmall ? 'small' : 'all')
  }, [isKept, isSmall, mutate, photosComplete, projectId])

  const toggle = useCallback(
    (small = false) => {
      updated.current = projectId ?? null
      mutate(isKept ? false : small ? 'small' : 'all')
      notify(
        isKept
          ? t('The project is removed from this phone. Nothing changes on the server.')
          : saving
            ? t('The project is loaded onto this phone with the next Wi-Fi.')
            : t('The project is loaded onto this phone. Keep Arciva open until it is done.')
      )
    },
    [isKept, mutate, notify, projectId, saving]
  )

  if (!data || !projectId) return undefined
  const missing = kept && kept.here < kept.pictures
  return {
    // An older app would load all sizes.
    onSmall: !kept && data.data ? () => toggle(true) : undefined,
    label: !kept
      ? t('Keep on this phone')
      : missing && kept.waits
        ? t('Remove from this phone (waits for Wi-Fi)')
        : missing
          ? t('Remove from this phone ({value} loaded)', {
              value: formatPercent(kept.here / kept.pictures),
            })
          : t('Remove from this phone'),
    disabled: isPending || (!kept && !data.connected),
    onSelect: () => toggle(),
  }
}
