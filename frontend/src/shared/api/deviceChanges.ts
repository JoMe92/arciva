import type { ColorLabelValue } from './assets'
import { request } from './request'

type Adjustments = Record<string, unknown>

export type ServerMarks = {
  rating?: number
  color_label?: ColorLabelValue
  flag?: 'none' | 'picked' | 'rejected'
}

/** What a photo was like when this device saw it last, and what it is now. */
export type PhotoChange = {
  project_id: string
  asset_id: string
  marks?: { changed_at: string; base: ServerMarks; now: ServerMarks }
  edits?: { changed_at: string; base: Adjustments | null; now: Adjustments | null; turn: number }
}

export type MergedPhoto = {
  project_id: string
  asset_id: string
  result: 'saved' | 'gone' | 'images_missing'
  /** The name of the version that keeps the edits that lost. */
  version?: string | null
}

export const MAX_CHANGES = 200

/** Merges changes that were made some time ago into those of other devices. */
export const sendDeviceChanges = (device: string, photos: PhotoChange[], init?: RequestInit) =>
  request<MergedPhoto[]>('/v1/device-changes', {
    ...init,
    method: 'POST',
    body: JSON.stringify({ device, sent_at: new Date().toISOString(), photos }),
  })
