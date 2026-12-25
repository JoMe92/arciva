import { request } from './request'

export type OriginalsState =
  'connected' | 'not_prepared' | 'not_connected' | 'not_writable' | 'taken_over'

export type DamagedPhoto = {
  asset_id: string
  name: string
  /** Codes that say why, see `reasonOf`. */
  warnings?: string[]
  /** Ids of the projects it is in. */
  projects?: string[]
}

export type ProcessingState = {
  /** False while imported photos wait without anybody working on them. */
  running: boolean
  /** Uploaded photos that are not ready yet. */
  waiting: number
  /** Photos that are arriving, from any window or device. */
  uploading?: number
  /** Photos of the last days that arrived with a damaged file, latest first. */
  broken?: DamagedPhoto[]
  /** Anything but "connected" lets imports wait, although the worker runs. */
  originals: OriginalsState
}

export type OriginalsPlace = {
  /** False if the originals are in the usual folder, next to the previews. */
  chosen: boolean
  state: OriginalsState
  folder: string | null
}

/** `LibraryUpdates` keeps the answer up to date. */
export const PROCESSING_KEY = ['processing-state']

export const fetchProcessingState = () => request<ProcessingState>('/v1/processing')

export const fetchOriginalsPlace = () => request<OriginalsPlace>('/v1/processing/originals')
