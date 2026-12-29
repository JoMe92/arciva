import { useState } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Holds news that can wait until the user goes to another page.
 *
 * What comes after the page would push it down under a finger that is about to press.
 * News that is there from the beginning, before anything can be pressed, is not held.
 */
export function useOnNextPage(news: boolean) {
  const { pathname } = useLocation()
  // The page on which the news came. `null` when it may be shown.
  const [cameOn, setCameOn] = useState<string | null | undefined>(news ? null : undefined)
  let place = cameOn
  if (!news) place = undefined
  else if (place === undefined) place = pathname
  else if (place !== pathname) place = null
  if (place !== cameOn) setCameOn(place)
  return news && place === null
}
