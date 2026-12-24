import { request } from './request'

export type ProcessingState = {
  /** False while imported photos wait without anybody working on them. */
  running: boolean
  /** Uploaded photos that are not ready yet. */
  waiting: number
  /** Photos of the last days that arrived with a damaged file, latest first. */
  broken?: { asset_id: string; name: string }[]
}

export const fetchProcessingState = () => request<ProcessingState>('/v1/processing')
