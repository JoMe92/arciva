import { request } from './request'

export type ProcessingState = {
  /** False while imported photos wait without anybody working on them. */
  running: boolean
}

export const fetchProcessingState = () => request<ProcessingState>('/v1/processing')
