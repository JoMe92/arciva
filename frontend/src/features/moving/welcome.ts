import { useQuery } from '@tanstack/react-query'
import { fetchImageHubAssets } from '../../shared/api/hub'

const key = (userId: string) => `arciva-welcomed-${userId}`

/** Each account is asked once where its photos are. */
export const rememberWelcome = (userId: string) =>
  window.localStorage.setItem(key(userId), new Date().toISOString())

/**
 * Whether to ask a new account which app it comes from. Not only after signing up:
 * most accounts are added by somebody else.
 */
export function useWelcome(userId: string | undefined, noProjects: boolean) {
  const possible = Boolean(userId && noProjects && !window.localStorage.getItem(key(userId)))
  const { data, isPending } = useQuery({
    queryKey: ['welcome', userId],
    enabled: possible,
    queryFn: () => fetchImageHubAssets({ mode: 'all', limit: 1 }),
    // The start page is fine as well.
    retry: false,
    gcTime: 0,
  })
  return { checking: possible && isPending, welcome: possible && data?.total === 0 }
}
