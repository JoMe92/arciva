import { useQuery } from '@tanstack/react-query'
import { getRecognition } from '../../shared/api/things'
import { RECOGNITION_KEY } from './keys'

/** What the recognition is looking for. Asks again while photos wait. */
export function useRecognition(often = false) {
  return useQuery({
    queryKey: RECOGNITION_KEY,
    queryFn: getRecognition,
    staleTime: 5_000,
    retry: false,
    refetchInterval: ({ state }) => (often && state.data?.waiting ? 3_000 : false),
  })
}
