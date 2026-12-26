import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useMobileData } from '../../shared/mobileData'
import { fetchPhotosHere } from '../../shared/offline'

export const PHOTOS_HERE_KEY = ['photos-here']

/** The photos that have a picture on this phone. Undefined in a browser or with an older app. */
export function usePhotosHere(enabled = true) {
  const known = useMobileData() !== null
  const { data } = useQuery({
    queryKey: PHOTOS_HERE_KEY,
    queryFn: fetchPhotosHere,
    enabled: enabled && known,
    // The app counts all of its files the first time.
    staleTime: 30_000,
  })
  return useMemo(
    () => (data && known ? { ids: new Set(data.ids), projects: data.projects } : undefined),
    [data, known]
  )
}
