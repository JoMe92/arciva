import { t } from '../shared/i18n'

export type ShapeKind = 'point' | 'area' | 'arrow' | 'line'
/** The points are parts of the width and height of the photo. */
export type Shape = { kind: ShapeKind; points: [number, number][] }

export type Photo = {
  number: number
  version: number
  width: number
  height: number
  /** For the owner, or only for this visitor to download if no selection is asked for. */
  chosen: boolean
  stars: number
  /** Of the file to download. */
  bytes?: number | null
}

export type Comment = {
  id: number
  /** Null: about the whole gallery. */
  number: number | null
  version?: number | null
  text: string
  shape: Shape | null
  created_at: string
  done: boolean
  by_owner: boolean
  name: string | null
  mine: boolean
}

export type Gallery = {
  title: string
  sender?: string
  text?: string
  /** Number of a photo. */
  cover?: number
  imprint?: string
  privacy?: string
  downloads: 'web' | 'full' | null
  /** Until the next day, because much was loaded. */
  downloads_paused?: boolean
  selection: boolean
  selection_limit?: number | null
  stars: boolean
  comments_allowed: boolean
  ends_at: string | null
  photos: Photo[]
  comments: Comment[]
  /** False while photos are still added. A gallery host has them all from the start. */
  complete?: boolean
  /** The name is empty for a choice from before visitors were asked for one. */
  me: { name: string; sent: boolean; sent_at?: string | null } | null
}

export const canDownload = ({ downloads, downloads_paused, complete, photos }: Gallery) =>
  !!downloads && !downloads_paused && complete !== false && photos.length > 0

/** Selecting is for the owner, or else to download only some photos. */
export const canSelect = (gallery: Gallery) =>
  gallery.selection ? !gallery.me?.sent : canDownload(gallery) && gallery.photos.length > 1

export class Refused extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

const words = (status: number) => {
  if (status === 429) return t('That was too often. Please wait a moment.')
  if (status === 412) return t('This photo has changed. Reload the gallery.')
  if (status === 409) return t('That is not possible any more. Load the page again.')
  return t('That did not work. Please try again.')
}

export const addressOf = (token: string) => `/v1/shared/${encodeURIComponent(token)}`

export async function ask<T = void>(
  token: string,
  path = '',
  method = 'GET',
  body?: unknown
): Promise<T> {
  const response = await fetch(addressOf(token) + path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Refused(0, t('No connection. Please try again.'))
  })
  if (!response.ok) throw new Refused(response.status, words(response.status))
  return (response.status === 204 ? undefined : await response.json()) as T
}

/** The version makes the browser load a retouched photo again. */
export const photoUrl = (token: string, photo: Photo, size: 'thumb' | 'preview' | 'download') =>
  `${addressOf(token)}/photos/${photo.number}/${size}?v=${photo.version}`
