import { useCallback, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { searchByMeaning } from '../../shared/api/ai'
import type { RequestError } from '../../shared/api/request'
import { withReset } from './limitReset'
import { useAi } from './useAi'

/** Long enough that nobody is still typing. */
const PAUSE_MS = 600

/**
 * Search for what photos show. It starts when asked to, or by itself when no photo has the
 * words. The latter only with a quick service, not with the plan of the user.
 */
export function useMeaningSearch(search: string, projectId?: string, wordsFound = true) {
  const { data: ai } = useAi()
  const [asked, setAsked] = useState('')
  const question = search.trim()
  // Typing on goes back to the search for words.
  const active = Boolean(question) && question === asked
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['ai-search', projectId, asked],
    queryFn: () => searchByMeaning(asked, projectId),
    enabled: active,
    // New photos do not change results somebody is looking at.
    staleTime: Infinity,
    retry: false,
  })
  const ask = useCallback(() => {
    if (active && error) void refetch()
    setAsked(question)
  }, [active, error, question, refetch])
  const [left, setLeft] = useState('')
  const leave = useCallback(() => {
    setAsked('')
    setLeft(question)
  }, [question])
  const available = Boolean(ai?.enabled && ai.done && question)
  const starts =
    available && Boolean(ai?.search_service) && !wordsFound && !active && question !== left
  useEffect(() => {
    if (!starts || question.length < 3) return
    const timer = window.setTimeout(() => setAsked(question), PAUSE_MS)
    return () => window.clearTimeout(timer)
  }, [starts, question])

  return {
    /** Photos of the library that this search cannot find yet. */
    unknown: ai ? ai.new + ai.waiting + ai.failed : 0,
    available,
    active,
    pending: active && isFetching,
    /** The best first, or null while there is no answer. */
    photos: active && data ? data.photos : null,
    error:
      active && !isFetching && error
        ? withReset(error.message, (error as RequestError).retryAt)
        : null,
    ask,
    leave,
  }
}

export type MeaningSearch = ReturnType<typeof useMeaningSearch>
