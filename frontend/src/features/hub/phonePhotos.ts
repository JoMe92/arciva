import { useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { captureTime } from '../../shared/captureTime'
import { expectChanges } from '../../shared/hooks/useChanges'
import { useLibraryOpen } from '../../shared/library'
import { hasPlugin } from '../../shared/native'
import { fetchPhonePhotos, PHONE_KEY, phonePicture, type PhonePhoto } from '../../shared/phone'
import { useAuth } from '../auth/AuthContext'
import type { HubTile } from './types'

const WAITING_MS = 10_000
const IDLE_MS = 60_000

/**
 * Photos of this phone that wait for the backup. Always empty in a browser, and if the lists of
 * the library have the photos of the phone already.
 */
export function usePhonePhotos(): PhonePhoto[] {
  const { user } = useAuth()
  const inLists = useLibraryOpen()
  const { data } = useQuery({
    queryKey: PHONE_KEY,
    queryFn: fetchPhonePhotos,
    enabled: hasPlugin('ArcivaPhone') && !inLists,
    refetchInterval: ({ state }) => (state.data?.photos.length ? WAITING_MS : IDLE_MS),
  })
  // Whoever else logs in on this phone does not get its photos into the library.
  const photos = !inLists && data?.account === user?.id ? data?.photos : undefined
  const count = photos?.length ?? 0
  const before = useRef(0)
  useEffect(() => {
    // Those that arrived are now among the photos of the server.
    if (count < before.current) expectChanges()
    before.current = count
  }, [count])
  return useMemo(() => photos ?? [], [photos])
}

/** As the server writes it: what the clock showed there. */
const wallTime = (time: number) =>
  new Date(time - new Date(time).getTimezoneOffset() * 60_000).toISOString()

const typeOf = (type: string) =>
  type.startsWith('video/') ? 'VIDEO' : /dng|raw|\/x-|octet/.test(type) ? 'RAW' : 'JPEG'

export function phoneTile(photo: PhonePhoto): HubTile {
  const id = `phone-${photo.id}`
  return {
    id,
    // The server does not know it, so nothing can be done with it there.
    assetIds: [],
    isPaired: false,
    phone: photo,
    primary: {
      asset_id: id,
      original_filename: photo.name,
      type: typeOf(photo.type),
      taken_at: wallTime(photo.taken),
      thumb_url: phonePicture(photo.id, 512),
    },
  }
}

const timeOf = ({ primary }: HubTile) =>
  Date.parse(captureTime(primary.taken_at) ?? primary.created_at ?? '') || 0

/**
 * One timeline of the photos of the server and those that are only on the phone, the newest
 * first. As long as older photos of the server are missing, those of the phone are as well.
 */
export function withPhonePhotos(
  tiles: HubTile[],
  photos: PhonePhoto[],
  complete: boolean
): HubTile[] {
  if (!photos.length || (!complete && !tiles.length)) return tiles
  const end = complete ? -Infinity : timeOf(tiles[tiles.length - 1])
  const waiting = photos.map(phoneTile).filter((tile) => timeOf(tile) >= end)
  waiting.sort((a, b) => timeOf(b) - timeOf(a))
  const timeline: HubTile[] = []
  let shown = 0
  for (const photo of waiting) {
    // It comes before the first photo that is not newer. The library is sorted, and may
    // be too long to look at each photo of it.
    let end = tiles.length
    let start = shown
    while (start < end) {
      const middle = (start + end) >> 1
      if (timeOf(tiles[middle]) <= timeOf(photo)) end = middle
      else start = middle + 1
    }
    for (; shown < start; shown += 1) timeline.push(tiles[shown])
    timeline.push(photo)
  }
  return timeline.concat(tiles.slice(shown))
}
