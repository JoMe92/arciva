import { useCallback, useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { searchByMeaning } from '../../shared/api/ai'
import type { RequestError } from '../../shared/api/request'
import { withReset } from './limitReset'
import { useAi } from './useAi'
import { fromServer } from '../../shared/i18n'

/** Long enough that nobody is still typing. */
const PAUSE_MS = 600

/**
 * Search for what photos show. It starts when asked to, or by itself when no photo has the
 * words. The latter only if it is free, or the user allows it.
 */
export function useMeaningSearch(search: string, projectId?: string, wordsFound = true) {
  const { data: ai } = useAi()
  const [asked, setAsked] = useState('')
  const [without, setWithout] = useState<string[]>([])
  const question = search.trim()
  // Typing on goes back to the search for words.
  const active = Boolean(question) && question === asked
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['ai-search', projectId, asked, without],
    queryFn: () => searchByMeaning(asked, projectId, without),
    enabled: active,
    // Without one of the conditions, the others stay in their place until the answer is here.
    placeholderData: without.length ? keepPreviousData : undefined,
    // New photos do not change results somebody is looking at. Where the AI gave no answer,
    // it may next time.
    staleTime: ({ state }) => (state.data?.problem ? 0 : Infinity),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  })
  // Without a network, the question waits and nothing is fetched yet.
  const pending = active && (isFetching || (!data && !error))
  const answer = active && !pending && !error ? data : undefined
  const ask = useCallback(() => {
    if (active && (error || data?.problem)) void refetch()
    else setWithout([])
    setAsked(question)
  }, [active, data?.problem, error, question, refetch])
  const takeBack = useCallback((id: string) => setWithout((ids) => [...ids, id]), [])
  const [left, setLeft] = useState('')
  const leave = useCallback(() => {
    setAsked('')
    setLeft(question)
  }, [question])
  const available = Boolean(ai?.can_search && question)
  const starts =
    available && Boolean(ai?.searches_by_itself) && !wordsFound && !active && question !== left
  useEffect(() => {
    if (!starts || question.length < 3) return
    const timer = window.setTimeout(() => {
      setWithout([])
      setAsked(question)
    }, PAUSE_MS)
    return () => window.clearTimeout(timer)
  }, [starts, question])

  return {
    /** Photos of the library that this search cannot find yet. */
    unknown: data?.missed ?? 0,
    available,
    active,
    pending,
    /** The best first, or null while there is no answer. */
    photos: answer?.photos ?? null,
    /** Asked, but there is no answer: `MeaningSearchState` takes the place of the photos. */
    unanswered: active && !answer,
    error:
      active && !pending && error
        ? withReset(error.message, (error as RequestError).retryAt)
        : null,
    /** What the question says about date, rating or people. */
    conditions: (active && data?.conditions) || [],
    /** Searches again without one of the conditions. */
    takeBack,
    more: (active && data?.more) || 0,
    /** Only the look of the photos counted, and why. */
    problem: active && data?.problem ? fromServer(data.problem) : null,
    ask,
    leave,
  }
}

export type MeaningSearch = ReturnType<typeof useMeaningSearch>
