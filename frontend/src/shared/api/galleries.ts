import { requireBase } from './base'
import { errorFrom, request } from './request'

export type GalleryOptions = {
  title: string
  downloads: boolean
  /** Null for a link without an end. */
  expires_at: string | null
  /** What visitors have to enter. Without it, nothing changes; empty removes it. */
  password?: string
}

export type Gallery = Omit<GalleryOptions, 'password'> & {
  id: string
  created_at: string
  /** Null if the server can no longer show the link, because its secret key has changed. */
  token: string | null
  total: number
  finished: number
  status: 'rendering' | 'ready' | 'failed'
  error_message: string | null
  has_password: boolean
  /** How often it was opened, and when last. */
  views: number
  last_viewed_at: string | null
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

/** For visitors. Fails with status 403 if the gallery asks for a password. */
export async function fetchSharedGallery(token: string): Promise<SharedGallery> {
  // The cookie says that this visitor knows the password.
  const res = await fetch(requireBase(sharedPath(token)), { credentials: 'include' })
  if (!res.ok) throw await errorFrom(res)
  return res.json()
}

export const enterSharedGallery = (token: string, password: string) =>
  request<void>(`${sharedPath(token)}/visit`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  })

export const sharedPhotoUrl = (
  token: string,
  number: number,
  size: 'thumb' | 'preview' | 'download'
) => requireBase(`${sharedPath(token)}/photos/${number}/${size}`)
