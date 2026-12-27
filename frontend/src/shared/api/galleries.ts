import type { Shape } from '../../visitor/api'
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
  /** The rest is only for galleries on the gallery host. */
  text?: string
  sender?: string
  stars?: boolean
  comments_allowed?: boolean
  /** Downloads are as large as the photo. */
  full_size?: boolean
  /** The number of the photo at the top of the page. */
  cover?: number | null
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
  /** An older server does not know the rest. */
  on_host?: boolean
  /** The whole link, if it does not lead to this server. */
  link?: string | null
  /** Whether it is on the gallery host already. */
  published?: boolean
  /** How many photos have arrived there, while a new gallery is uploaded. */
  uploaded?: number | null
  publish_problem?: string | null
  open_comments?: number
  /** How many visitors have chosen photos but not sent them. */
  still_choosing?: number
  /** Those at the beginning, to find the gallery by looking. */
  first_photos?: Pick<GalleryPhoto, 'number' | 'version'>[]
}

export type GalleryPhoto = {
  number: number
  asset_id: string
  version: number
  width: number
  height: number
  /** Names of visitors. Empty for those at this server, who do not give one. */
  chosen_by: string[]
  note: string
  stars: [string, number][]
}

export type GalleryComment = {
  id: number
  /** Null: about the whole gallery. */
  number: number | null
  text: string
  shape: Shape | null
  created_at: string
  done: boolean
  by_owner: boolean
  name: string | null
}

export type GalleryDetail = Gallery & {
  project_id: string | null
  /** The newest gallery with the finished photos of this selection. */
  delivery?: { id: string; created_at: string; on_host: boolean; ready: boolean } | null
  photos: GalleryPhoto[]
  visitors: { id: number; name: string; sent_at: string | null; message: string; chosen: number }[]
  comments: GalleryComment[]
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

/** Also asks the gallery host for news. They are in one of the next answers. */
export const fetchFreshGalleries = () => request<Gallery[]>(`${PATH}?fresh=true`)

export const fetchGallery = (id: string) => request<GalleryDetail>(`${PATH}/${id}?fresh=true`)

const change = (path: string, method: string, body?: unknown) =>
  request<void>(`${PATH}/${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  })

export const markGallerySeen = (id: string) => change(`${id}/seen`, 'POST')
export const addToGallery = (id: string, photo_ids: string[]) =>
  change(`${id}/photos`, 'POST', { photo_ids })
export const removeFromGallery = (id: string, number: number) =>
  change(`${id}/photos/${number}`, 'DELETE')
/** Makes all copies again, with the edits the photos have now. */
export const refreshGallery = (id: string) => change(`${id}/refresh`, 'POST')
export const answerInGallery = (id: string, number: number | null, text: string) =>
  change(`${id}/comments`, 'POST', { number, text })
export const finishComment = (id: string, comment: number, done: boolean) =>
  change(`${id}/comments/${comment}`, 'PUT', { done })
export const deleteGalleryComment = (id: string, comment: number) =>
  change(`${id}/comments/${comment}`, 'DELETE')
export const reopenForVisitor = (id: string, visitor: number) =>
  change(`${id}/visitors/${visitor}/reopen`, 'POST')

/** The copy that visitors see, for the owner also when the link has ended. */
export const galleryPhotoUrl = (
  id: string,
  { number, version }: Pick<GalleryPhoto, 'number' | 'version'>,
  size: 'thumb' | 'preview'
) => requireBase(`${PATH}/${id}/photos/${number}/${size}?v=${version}`)

export const createGallery = (
  options: GalleryOptions & {
    on_host?: boolean
    project_id: string | null
    photo_ids: string[]
    /** The gallery whose selection these finished photos are. */
    delivers_id?: string
  }
) => request<Gallery>(PATH, { method: 'POST', body: JSON.stringify(options) })

export const changeGallery = (id: string, options: GalleryOptions) =>
  request<Gallery>(`${PATH}/${id}`, { method: 'PUT', body: JSON.stringify(options) })

/** Moves it from this server to the gallery host, where it has another link. */
export const publishGallery = (id: string, password?: string) =>
  request<Gallery>(`${PATH}/${id}/publish`, { method: 'POST', body: JSON.stringify({ password }) })

export const deleteGallery = (id: string) => request<void>(`${PATH}/${id}`, { method: 'DELETE' })

export const fetchSelection = (id: string) => request<GallerySelection>(`${PATH}/${id}/selection`)

/** Visitors can change their selection again. */
export const reopenSelection = (id: string) =>
  request<void>(`${PATH}/${id}/selection/reopen`, { method: 'POST' })

/** The address that is passed on. */
export const galleryLink = ({ token, link }: Pick<Gallery, 'token' | 'link'>) =>
  link ?? `${serverOrigin()}/g/${token}`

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
