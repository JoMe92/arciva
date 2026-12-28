import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { accountNews } from '../../shared/api/auth'
import { useAuth } from './AuthContext'

/** So that going through the pages does not ask the server each time. */
const AT_MOST_EVERY_MS = 60_000

/**
 * Asks for the news of the account when the page changes and when the window comes back, as the
 * account itself is only loaded at the start.
 */
export function useAccountNews() {
  const { user, noteChange } = useAuth()
  const { pathname } = useLocation()
  const shown = useRef({ user, pathname })
  const askedAt = useRef(-Infinity)

  const ask = useRef(() => {
    const id = shown.current.user?.id
    if (!id || performance.now() - askedAt.current < AT_MOST_EVERY_MS) return
    askedAt.current = performance.now()
    accountNews().then(
      (news) => {
        const now = shown.current.user
        // Somebody else may have logged in meanwhile.
        if (!news || news.id !== id || now?.id !== id) return
        const { new_devices = 0, login_changes = [] } = news
        const known = now.login_changes ?? []
        if (new_devices === (now.new_devices ?? 0) && `${login_changes}` === `${known}`) return
        noteChange({ new_devices, login_changes })
      },
      // Without a connection, the next page or the next visit asks again.
      () => undefined
    )
  })

  useEffect(() => {
    const before = shown.current.pathname
    shown.current = { user, pathname }
    if (before !== pathname) ask.current()
  }, [user, pathname])

  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') ask.current()
    }
    window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [])
}
