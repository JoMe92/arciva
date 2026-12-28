import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import * as authApi from '../../shared/api/auth'
import { forgetRequests } from '../agent/agentStore'
import { forgetImport, setImportOwner } from '../hub/importPhotos'
import { forgetSharedPhotos, setSharedOwner } from '../hub/sharedPhotos'
import { SESSION_ENDED } from '../../shared/api/request'
import { isNative } from '../../shared/native'
import { untilNextTry } from '../../shared/api/server'
import { useNewerAnswer } from '../../shared/hooks/useNewerAnswer'
import { openOutbox, sendNow } from '../../shared/saving/outbox'
import { forgetVisits } from '../workspace/lastVisit'
import { forgetAccount, keepFor } from '../../shared/offline'
import { closeLibrary, openLibrary, sendLibrary } from '../../shared/library'
import { t } from '../../shared/i18n'

export type AuthContextValue = {
  user: authApi.AuthUser | null
  initializing: boolean
  /** Why nobody knows yet who is logged in: there is no answer, or the server has a problem. */
  waitsFor: 'connection' | 'server' | null
  login: (email: string, password: string, code?: string) => Promise<void>
  signup: (email: string, password: string, setupCode?: string) => Promise<void>
  logout: () => Promise<void>
  /** Shows a change of the own account at once. */
  noteChange: (change: Partial<authApi.AuthUser>) => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<authApi.AuthUser | null>(null)
  const [initializing, setInitializing] = useState(true)
  const [waitsFor, setWaitsFor] = useState<AuthContextValue['waitsFor']>(null)
  /** Also after the login has expired. */
  const lastAccount = useRef<string | null>(null)

  useEffect(() => {
    const stop = new AbortController()
    /** Null only if the server says that nobody is logged in. */
    const whoIsThere = async () => {
      while (!stop.signal.aborted) {
        try {
          return await authApi.me()
        } catch (error) {
          const { status } = error as { status?: number }
          if (status === 401) return null
          // Without a connection, the app for phones answers by itself, with 503.
          const answered = status !== undefined && !(isNative() && status === 503)
          // The login would look as if the session were over, and could not work either.
          if (!stop.signal.aborted) setWaitsFor(answered ? 'server' : 'connection')
          await untilNextTry(stop.signal)
        }
      }
      return null
    }
    const start = async () => {
      const current = await whoIsThere()
      const opened = await (current &&
        openLibrary(current.id, current.email).then(
          () => current,
          () => null
        ))
      if (stop.signal.aborted) return
      setUser(opened)
      setWaitsFor(null)
      setInitializing(false)
    }
    void start()
    return () => stop.abort()
  }, [])

  // The app for phones starts with the account of last time. If the session is over,
  // `SESSION_ENDED` shows the login.
  useNewerAnswer('/auth/me', () => {
    authApi.me().then(
      async (current) => {
        // The app ended in the middle of a login. What it kept is that of the account before.
        if (user?.id !== current.id) await keepFor(current.id)
        await openLibrary(current.id, current.email)
        if (user && user.id !== current.id) queryClient.clear()
        setUser(current)
      },
      () => undefined
    )
  })

  useEffect(() => {
    if (initializing) return
    // In the app for phones, `openLibrary` has done it.
    void openOutbox(user?.id ?? null)
    if (!user) void closeLibrary()
  }, [initializing, user])

  // Earlier than the paint, so that nobody sees the names of photos of another account, or what
  // it has written to the assistant.
  const account = user?.id ?? null
  useLayoutEffect(() => {
    if (initializing) return
    setImportOwner(account)
    setSharedOwner(account)
    if (!account) return
    if (lastAccount.current && lastAccount.current !== account) {
      forgetVisits()
      forgetRequests()
    }
    lastAccount.current = account
  }, [initializing, account])

  // The session expired, or another device changed the password.
  useEffect(() => {
    const end = () => {
      setUser(null)
      queryClient.clear()
    }
    window.addEventListener(SESSION_ENDED, end)
    return () => window.removeEventListener(SESSION_ENDED, end)
  }, [queryClient])

  const handleLogin = useCallback(
    async (email: string, password: string, code?: string) => {
      const nextUser = await authApi.login({ email: normalizeEmail(email), password, code })
      await keepFor(nextUser.id)
      await openLibrary(nextUser.id, nextUser.email)
      queryClient.clear()
      setUser(nextUser)
    },
    [queryClient]
  )

  const handleSignup = useCallback(
    async (email: string, password: string, setupCode?: string) => {
      const nextUser = await authApi.signup({
        email: normalizeEmail(email),
        password,
        setup_code: setupCode,
      })
      await keepFor(nextUser.id)
      await openLibrary(nextUser.id, nextUser.email)
      queryClient.clear()
      setUser(nextUser)
    },
    [queryClient]
  )

  const handleLogout = useCallback(async () => {
    // What cannot be sent now stays on this device for the next login.
    await Promise.race([sendNow().then(sendLibrary), new Promise((done) => setTimeout(done, 3000))])
    await authApi.logout().catch((error: { status?: number }) => {
      // Without a session, this device is logged out already.
      if (error.status !== 401) throw error
    })
    // The app for phones can end at any moment, and then it must not start with this account.
    const forgotten = forgetAccount()
    await closeLibrary()
    await forgotten
    // Photos that were shared with Arciva, but not imported yet.
    await forgetSharedPhotos().catch(() => undefined)
    forgetImport()
    forgetVisits()
    forgetRequests()
    queryClient.clear()
    setUser(null)
  }, [queryClient])

  const noteChange = useCallback(
    (change: Partial<authApi.AuthUser>) =>
      setUser((current) => current && { ...current, ...change }),
    []
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      initializing,
      waitsFor,
      login: handleLogin,
      signup: handleSignup,
      logout: handleLogout,
      noteChange,
    }),
    [user, initializing, waitsFor, handleLogin, handleSignup, handleLogout, noteChange]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
