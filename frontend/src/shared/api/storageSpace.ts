import { request } from './request'

/** The disk with the photos. All accounts share it. */
export type StorageSpace = {
  total_bytes: number
  used_bytes: number
  free_bytes: number
  /** What one of the latest photos takes with its previews. Null without photos. */
  photo_bytes: number | null
  /** About how many more photos of this size fit. */
  photos_left: number | null
}

export const fetchStorageSpace = () => request<StorageSpace>('/v1/storage-space')
