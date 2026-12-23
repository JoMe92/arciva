import { request } from './request'

export type NetworkAccess = {
  /** False if whoever set up the server decides about it. */
  available: boolean
  enabled: boolean
  urls: string[]
}

export const fetchNetworkAccess = () => request<NetworkAccess>('/v1/network-access')

export const changeNetworkAccess = (enabled: boolean) =>
  request<NetworkAccess>('/v1/network-access', {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  })
