import { requireFeature } from './features'
import { request } from './request'

/** The small server in the internet that shows galleries. */
export type GalleryHost = {
  connected: boolean
  address: string | null
  /** Why the last attempt failed. */
  problem: string | null
  reached_at: string | null
  /** While Arciva sets one up at Fly.io. */
  setting_up: boolean
  step: 'app' | 'volume' | 'machine' | 'start' | null
  setup_error: string | null
}

/** Empty where the gallery host does not say it, such as an older one. */
export type GalleryHostSpace = {
  total_bytes: number | null
  free_bytes: number | null
  /** How much visitors may load on one day, and have loaded today. */
  day_bytes: number | null
  sent_bytes: number | null
}

const PATH = '/v1/gallery-host'

export const GALLERY_HOST_KEY = ['gallery-host']

export const fetchGalleryHost = () => request<GalleryHost>(PATH)

export const connectGalleryHost = (body: { address: string; key: string }) =>
  request<GalleryHost>(PATH, { method: 'PUT', body: JSON.stringify(body) })

export const setUpAtFly = async (body: {
  token: string
  name: string
  organisation: string
  /** Only connects to one that is there. */
  existing: boolean
}) => {
  // An older server would set up a new one instead.
  if (body.existing) await requireFeature('gallery-host-again')
  return request<GalleryHost>(`${PATH}/fly`, { method: 'POST', body: JSON.stringify(body) })
}

/** Whether Fly.io could load the image for a new one. */
export const fetchGalleryHostImage = () =>
  request<{ state: 'ready' | 'missing' | 'unknown' }>(`${PATH}/image`)

export const GALLERY_SPACE_KEY = [...GALLERY_HOST_KEY, 'space']

export const fetchGallerySpace = () => request<GalleryHostSpace>(`${PATH}/space`)

/** What a gallery of these photos would need there, about. */
export const fetchGalleryNeed = (body: { photo_ids: string[]; full_size: boolean }) =>
  request<{ stored_bytes: number; download_bytes: number }>(`${PATH}/need`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

export const limitGalleryDay = (gb_a_day: number) =>
  request<void>(`${PATH}/limit`, { method: 'PUT', body: JSON.stringify({ gb_a_day }) })

export const enlargeGalleryHost = (body: { token: string; size_gb: number }) =>
  request<void>(`${PATH}/fly/storage`, {
    method: 'POST',
    body: JSON.stringify({ ...body, price_accepted: true }),
  })

export const disconnectGalleryHost = (force: boolean) =>
  request<void>(`${PATH}?force=${force}`, { method: 'DELETE' })
