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

const PATH = '/v1/gallery-host'

export const GALLERY_HOST_KEY = ['gallery-host']

export const fetchGalleryHost = () => request<GalleryHost>(PATH)

export const connectGalleryHost = (body: { address: string; key: string }) =>
  request<GalleryHost>(PATH, { method: 'PUT', body: JSON.stringify(body) })

export const setUpAtFly = (body: { token: string; name: string; organisation: string }) =>
  request<GalleryHost>(`${PATH}/fly`, { method: 'POST', body: JSON.stringify(body) })

export const disconnectGalleryHost = (force: boolean) =>
  request<void>(`${PATH}?force=${force}`, { method: 'DELETE' })
