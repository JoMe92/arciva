import { useQuery } from '@tanstack/react-query'
import type { Gallery } from '../../shared/api/galleries'
import { fetchGalleryHost, GALLERY_HOST_KEY } from '../../shared/api/galleryHost'
import { t } from '../../shared/i18n'
import { serverOrigin } from '../../shared/native'
import { useAuth } from '../auth/AuthContext'

/** From where a link to this server can be opened. */
export type Reach = 'computer' | 'network' | 'address'

const COMPUTER = /^(localhost|127\.[\d.]+|\[::1\])$/
/** Private addresses and those of Tailscale, */
const PRIVATE =
  /^((10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.[\d.]+|\[f[cde].*\])$/
/** and names that only a home network or Tailscale knows. */
const LOCAL_NAME = /^[^.[]+$|\.(ts\.net|local|lan|home|internal|home\.arpa|fritz\.box)$/

export const reachOf = (hostname: string): Reach =>
  COMPUTER.test(hostname)
    ? 'computer'
    : PRIVATE.test(hostname) || LOCAL_NAME.test(hostname)
      ? 'network'
      : 'address'

export const serverReach = () => reachOf(new URL(serverOrigin()).hostname)
export const serverHost = () => new URL(serverOrigin()).host

/** Nobody but the user can open its link. */
export const onlyHere = ({ on_host }: Pick<Gallery, 'on_host'>) =>
  !on_host && serverReach() === 'computer'

/** Where a gallery is, in the line that describes it. */
export const placeName = (gallery: Pick<Gallery, 'on_host'>) =>
  gallery.on_host
    ? t('on the internet')
    : {
        computer: t('only on this computer'),
        network: t('in your own network'),
        address: t('at the address of this server'),
      }[serverReach()]

/** Whether there is a gallery host, or the user can connect one. */
export function useInternet() {
  const { user } = useAuth()
  const host = useQuery({
    queryKey: GALLERY_HOST_KEY,
    queryFn: fetchGalleryHost,
    staleTime: 30_000,
    refetchInterval: ({ state }) => (state.data?.setting_up ? 2_000 : false),
  })
  const connected = host.data?.connected ?? false
  const isOwner = user?.is_owner ?? false
  return { host, connected, isOwner, possible: connected || isOwner }
}
