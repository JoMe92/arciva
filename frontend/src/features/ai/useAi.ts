import { useQuery } from '@tanstack/react-query'
import { getAi, type AiState } from '../../shared/api/ai'

export const AI_KEY = ['ai']

const FRESH_MS = 30_000

/**
 * While photos are analyzed, `LibraryUpdates` brings the state. It leaves out the case that
 * the assistant gives no answers, because the server has to ask the assistant for that.
 */
const nextCheck = (state: AiState | undefined) =>
  state?.enabled && state.problem ? FRESH_MS : false

/** What the AI does with the photos. The settings check more often while they are open. */
export function useAi(checkEvery?: (state: AiState | undefined) => number | false) {
  return useQuery({
    queryKey: AI_KEY,
    queryFn: getAi,
    staleTime: FRESH_MS,
    retry: false,
    refetchInterval: ({ state }) => (checkEvery ?? nextCheck)(state.data),
  })
}
