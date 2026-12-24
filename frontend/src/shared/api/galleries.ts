import { requireBase } from './base'
import { errorFrom, request } from './request'

export type GalleryOptions = {
  title: string
  downloads: boolean
  /** Null for a link without an end. */
  expires_at: string | null
}

export type Gallery = GalleryOptions & {
  id: string
  created_at: string
  token: string
  total: number
  finished: number
  status: 'rendering' | 'ready' | 'failed'
  error_message: string | null
}

export type SharedGallery = {
  title: string
  downloads: boolean
  /** False while photos are still added. */
  complete: boolean
  photos: { number: number; width: number; height: number }[]
}

const PATH = '/v1/galleries'

export const fetchGalleries = () => request<Gallery[]>(PATH)

export const createGallery = (
  options: GalleryOptions & { project_id: string | null; photo_ids: string[] }
) => request<Gallery>(PATH, { method: 'POST', body: JSON.stringify(options) })

export const changeGallery = (id: string, options: GalleryOptions) =>
  request<Gallery>(`${PATH}/${id}`, { method: 'PUT', body: JSON.stringify(options) })

export const deleteGallery = (id: string) => request<void>(`${PATH}/${id}`, { method: 'DELETE' })

/** The address that is passed on. */
export const galleryLink = ({ token }: Pick<Gallery, 'token'>) =>
  `${window.location.origin}/g/${token}`

const sharedPath = (token: string) => `/v1/shared/${encodeURIComponent(token)}`

/** For visitors, so without the session of an account. */
export async function fetchSharedGallery(token: string): Promise<SharedGallery> {
  const res = await fetch(requireBase(sharedPath(token)), { credentials: 'omit' })
  if (!res.ok) throw await errorFrom(res)
  return res.json()
}

export const sharedPhotoUrl = (
  token: string,
  number: number,
  size: 'thumb' | 'preview' | 'download'
) => requireBase(`${sharedPath(token)}/photos/${number}/${size}`)
