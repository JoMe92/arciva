import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getAi, type AiState } from '../../shared/api/ai'

export const AI_KEY = ['ai']
export const SEARCH_KEY = ['ai-search-settings']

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

/**
 * For a change that answers with the new state. If another account has logged in meanwhile,
 * the state of the one before is not shown to it.
 */
export function useTakeAiState() {
  const queryClient = useQueryClient()
  const shown = () => queryClient.getQueryCache().find({ queryKey: AI_KEY })
  return {
    onMutate: shown,
    onSuccess: (next: AiState, _: unknown, before: ReturnType<typeof shown>) => {
      // A login empties the cache, so what is there now belongs to the new account.
      if (before && before === shown()) {
        // A sign-in check for the previous program may still be running.
        void queryClient.cancelQueries({ queryKey: AI_KEY, exact: true })
        queryClient.setQueryData(AI_KEY, next)
      }
    },
  }
}
