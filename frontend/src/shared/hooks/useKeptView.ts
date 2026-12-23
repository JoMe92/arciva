import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

/**
 * What a page showed when it was left, for coming back to it. It lives as long as the
 * data of the page, a few minutes, and logging in empties both.
 *
 * Returns the last view, and a ref for the function that reads the current one.
 */
export function useKeptView<T>(name: string | null) {
  const client = useQueryClient()
  const [last] = useState(() => (name ? client.getQueryData<T>(['kept-view', name]) : undefined))
  const readRef = useRef<(() => T) | null>(null)
  useEffect(
    () => () => {
      if (name && readRef.current) client.setQueryData<T>(['kept-view', name], readRef.current())
    },
    [client, name]
  )
  return [last, readRef] as const
}
