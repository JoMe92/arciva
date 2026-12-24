import { useQuery } from '@tanstack/react-query'
import { getAi, type AiState } from '../../shared/api/ai'

export const AI_KEY = ['ai']

const WORKING_MS = 5_000
/** Imports of other devices also bring new photos. */
const IDLE_MS = 30_000

const nextCheck = (state: AiState | undefined) =>
  state?.enabled ? (state.waiting ? WORKING_MS : IDLE_MS) : false

/** What the AI does with the photos. The settings check more often while they are open. */
export function useAi(checkEvery?: (state: AiState | undefined) => number | false) {
  return useQuery({
    queryKey: AI_KEY,
    queryFn: getAi,
    staleTime: WORKING_MS,
    retry: false,
    refetchInterval: ({ state }) => (checkEvery ?? nextCheck)(state.data),
  })
}

