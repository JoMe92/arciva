import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FIRST_PHOTOS, projectAssetsPath } from '../../shared/api/assets'
import { isNative } from '../../shared/native'
import { fetchOffline, isConnected, OFFLINE_KEY, subscribeConnection } from '../../shared/offline'
import { usePhotoPlace, type PhotoPlace } from '../../shared/photoPlaces'
import { storedPhotoOrder } from '../../shared/photoOrder'

/**
 * Without a connection: `phone` if all photos of a project open, `server` if it does not open at
 * all. Of projects in between, each photo says it for itself. `opens` says that the list comes from
 * the library of the phone, whatever the app has kept.
 */
export function useProjectPlace(projectId: string, opens = false): PhotoPlace | undefined {
  const connected = useSyncExternalStore(subscribeConnection, isConnected)
  const { data } = useQuery({
    queryKey: OFFLINE_KEY,
    queryFn: fetchOffline,
    enabled: isNative() && !connected,
  })
  // The first thing that is asked for when the project is opened.
  const first = projectAssetsPath(projectId, storedPhotoOrder(), FIRST_PHOTOS)
  const list = usePhotoPlace(opens ? undefined : first)
  if (list !== 'phone') return list
  const kept = data?.projects.find(({ id }) => id === projectId)
  return kept && kept.here >= kept.pictures ? 'phone' : undefined
}
