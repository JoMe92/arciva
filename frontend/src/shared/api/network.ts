import { request } from './request'

/** Only the encrypted network of Tailscale, or the network of this moment as well. */
export type NetworkScope = 'tailscale' | 'home'

export type NetworkAccess = {
  /** False if whoever set up the server decides about it. */
  available: boolean
  enabled: boolean
  /** What the user chose. It is closed, without any address, in other networks. */
  scope: NetworkScope | null
  urls: string[]
}

export const fetchNetworkAccess = () => request<NetworkAccess>('/v1/network-access')

export const changeNetworkAccess = (scope: NetworkScope | null) =>
  request<NetworkAccess>('/v1/network-access', {
    method: 'PUT',
    body: JSON.stringify({ enabled: scope !== null, scope: scope ?? undefined }),
  })
