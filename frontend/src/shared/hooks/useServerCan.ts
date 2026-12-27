import { useQuery } from '@tanstack/react-query'
import { fetchFeatures, type ServerFeature } from '../api/features'

/** Whether the server can do this. Undefined until it has answered. */
export function useServerCan(feature: ServerFeature): boolean | undefined {
  const { data } = useQuery({
    queryKey: ['server-features'],
    queryFn: fetchFeatures,
    staleTime: Infinity,
    retry: 1,
  })
  return data?.includes(feature)
}
