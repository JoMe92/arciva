import { serverOrigin } from '../native'
import { requireBase } from './base'
import { errorFrom, request } from './request'
import { send } from './send'

export type GalleryOptions = {
  title: string
  downloads: boolean
  /** Null for a link without an end. */
  expires_at: string | null
  /** What visitors have to enter. Without it, nothing changes; empty removes it. */
  password?: string
  /** Visitors mark the photos they want, and write about them. */
  selection: boolean
  /** How many the owner expects. Visitors may choose more. */
  selection_limit: number | null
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
  /** When visitors have finished their selection. */
  selection_sent_at: string | null
  /** It was sent, and the owner has not looked at it. */
  selection_new: boolean
  chosen: number
}

/** What visitors chose or wrote about. */
export type GallerySelection = {
  project_id: string | null
  sent_at: string | null
  message: string
  photos: { asset_id: string; number: number; chosen: boolean; note: string }[]
}

export type SharedPhoto = {
  number: number
  width: number
  height: number
  chosen: boolean
  note: string
}

export type SharedGallery = {
  title: string
  downloads: boolean
  /** False while photos are still added. */
  complete: boolean
  photos: SharedPhoto[]
  selection: boolean
  selection_limit: number | null
  /** Then nothing can be changed any more. */
  selection_sent: boolean
}

const PATH = '/v1/galleries'

export const fetchGalleries = () => request<Gallery[]>(PATH)

export const createGallery = (
  options: GalleryOptions & { project_id: string | null; photo_ids: string[] }
) => request<Gallery>(PATH, { method: 'POST', body: JSON.stringify(options) })

export const changeGallery = (id: string, options: GalleryOptions) =>
  request<Gallery>(`${PATH}/${id}`, { method: 'PUT', body: JSON.stringify(options) })

export const deleteGallery = (id: string) => request<void>(`${PATH}/${id}`, { method: 'DELETE' })

export const fetchSelection = (id: string) => request<GallerySelection>(`${PATH}/${id}/selection`)

/** Visitors can change their selection again. */
export const reopenSelection = (id: string) =>
  request<void>(`${PATH}/${id}/selection/reopen`, { method: 'POST' })

/** The address that is passed on. */
export const galleryLink = ({ token }: Pick<Gallery, 'token'>) => `${serverOrigin()}/g/${token}`

/** A small picture for the owner, also when the link has ended. */
export const galleryThumbUrl = (id: string, number: number) =>
  requireBase(`${PATH}/${id}/photos/${number}/thumb`)

const sharedPath = (token: string) => `/v1/shared/${encodeURIComponent(token)}`

/** For visitors. Fails with status 403 if the gallery asks for a password. */
export async function fetchSharedGallery(token: string): Promise<SharedGallery> {
  // The cookie says that this visitor knows the password.
  const res = await send(requireBase(sharedPath(token)), { credentials: 'include' })
  if (!res.ok) throw await errorFrom(res)
  return res.json()
}

export const enterSharedGallery = (token: string, password: string) =>
  request<void>(`${sharedPath(token)}/visit`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  })

export const choosePhoto = (
  token: string,
  { number, chosen, note }: Pick<SharedPhoto, 'number' | 'chosen' | 'note'>
) =>
  request<void>(`${sharedPath(token)}/choices/${number}`, {
    method: 'PUT',
    body: JSON.stringify({ chosen, note }),
  })

export const sendSelection = (token: string, message: string) =>
  request<void>(`${sharedPath(token)}/choices/send`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  })

export const sharedPhotoUrl = (
  token: string,
  number: number,
  size: 'thumb' | 'preview' | 'download'
) => requireBase(`${sharedPath(token)}/photos/${number}/${size}`)
