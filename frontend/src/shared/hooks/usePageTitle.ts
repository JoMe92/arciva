import { useEffect } from 'react'

const APP = 'Arciva'

/** Names the tab of the browser, so that several open projects can be told apart. */
export function usePageTitle(name: string | undefined) {
  useEffect(() => {
    if (!name) return
    document.title = `${name} · ${APP}`
    return () => {
      document.title = APP
    }
  }, [name])
}
