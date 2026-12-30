import type { Shape } from '../../visitor/api'
import { serverOrigin } from '../native'
import { requireBase } from './base'
import { requireFeature } from './features'
import { request } from './request'

export type ClientFilter = {
  gallery?: string
  visitor?: number
  /** Zero finds every rating. Absence also permits an unrated photo. */
  stars?: number
  chosen?: boolean
  comment?: 'any' | 'open' | 'done'
  marked?: boolean
  mine?: number
}

export type ClientReview = {
  gallery: string
  number: number
  visitor: number
  stars: number
  chosen: boolean
  open: number
  done: number
  open_marked: number
  done_marked: number
  /** Stars from earlier servers have no known photo version. */
  version: number | null
  current_version: number
}

export type FeedbackGallery = {
  id: string
  title: string
  selection_new: boolean
  on_host: boolean
  feedback_revision: number
  feedback_checked_at: string | null
  visitors: { id: number; name: string; earlier: boolean }[]
}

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
  /** The password has to be entered again to put the gallery on the internet. */
  password_again?: boolean
  /** How often it was opened, and when last. */
  views: number
  last_viewed_at: string | null
  /** When visitors have finished their selection. */
  selection_sent_at: string | null
  /** It was sent, and the owner has not looked at it. */
  selection_new: boolean
  feedback_revision?: number
  feedback_checked_at?: string | null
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
  reviews?: ClientReview[]
  number: number
  asset_id: string
  version: number
  width: number
  height: number
  /** Names of visitors. Empty for a choice from before they were asked for one. */
  chosen_by: string[]
  note: string
  stars: [string, number][]
}

export type GalleryComment = {
  visitor_id?: number | null
  version?: number | null
  id: number
  /** Null: about the whole gallery. */
  number: number | null
  text: string
  shape: Shape | null
  /** Framing of the shared copy when the visitor drew the shape. */
  frame?: { turn: number; crop?: unknown; geometry?: unknown; distortion?: unknown } | null
  created_at: string
  done: boolean
  by_owner: boolean
  name: string | null
  /** From before the gallery was put on the internet. Visitors do not see it there. */
  earlier?: boolean
}

export type GalleryDetail = Gallery & {
  project_id: string | null
  /** The newest gallery with the finished photos of this selection. */
  delivery?: { id: string; created_at: string; on_host: boolean; ready: boolean } | null
  photos: GalleryPhoto[]
  /** The name is empty for a choice from before visitors were asked for one. */
  visitors: {
    id: number
    name: string
    sent_at: string | null
    message: string
    chosen: number
    /** From before the gallery was put on the internet. Cannot go on with the selection. */
    earlier?: boolean
  }[]
  comments: GalleryComment[]
}

/** What visitors chose or wrote about. */
export type GallerySelection = {
  project_id: string | null
  sent_at: string | null
  message: string
  photos: { asset_id: string; number: number; chosen: boolean; note: string }[]
}

const PATH = '/v1/galleries'

export type GalleryPhotoFeedback = {
  reviews?: ClientReview[]
  asset_id: string
  chosen: boolean
  open_comments: number
  galleries: string[]
}

export const fetchProjectFeedback = (id: string, signal: AbortSignal) =>
  request<GalleryPhotoFeedback[]>(`${PATH}/project/${id}?reviews=true`, { signal })

export const fetchAssetFeedback = (id: string, signal: AbortSignal) =>
  request<GalleryPhotoFeedback[]>(`${PATH}/asset/${id}`, { signal })

export const fetchFeedbackGalleries = (projectId?: string, signal?: AbortSignal) =>
  request<FeedbackGallery[]>(
    `${PATH}/feedback/list?fresh=true${projectId ? `&project_id=${projectId}` : ''}`,
    { signal }
  )

export const fetchGalleries = () => request<Gallery[]>(PATH)

/** Also asks the gallery host for news. They are in one of the next answers. */
export const fetchFreshGalleries = () => request<Gallery[]>(`${PATH}?fresh=true`)

export const fetchGallery = (id: string) => request<GalleryDetail>(`${PATH}/${id}?fresh=true`)

const change = (path: string, method: string, body?: unknown) =>
  request<void>(`${PATH}/${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  })

export const markGallerySeen = (id: string, revision?: number) =>
  change(`${id}/seen${revision === undefined ? '' : `?revision=${revision}`}`, 'POST')
export const syncGalleryFeedback = (id: string) => change(`${id}/sync`, 'POST')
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

export const createGallery = async (
  options: GalleryOptions & {
    on_host?: boolean
    project_id: string | null
    photo_ids: string[]
    /** The gallery whose selection these finished photos are. */
    delivers_id?: string
  }
) => {
  // An older server would not say which selection they are.
  if (options.delivers_id) await requireFeature('gallery-deliveries')
  return request<Gallery>(PATH, { method: 'POST', body: JSON.stringify(options) })
}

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
