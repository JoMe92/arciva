import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import * as authApi from '../../shared/api/auth'
import { forgetRequests } from '../agent/agentStore'
import { forgetImport, setImportOwner } from '../hub/importPhotos'
import { forgetSharedPhotos } from '../hub/sharedPhotos'
import { endEarlyQuestions, watchLogouts } from '../../shared/api/early'
import { SESSION_ENDED } from '../../shared/api/request'
import { useNewerAnswer } from '../../shared/hooks/useNewerAnswer'
import { openOutbox, sendNow } from '../../shared/saving/outbox'
import { forgetVisits } from '../workspace/lastVisit'
import {
  beginLogout,
  cancelLogout,
  forgetAccount,
  isLogoutUnfinished,
  keepFor,
} from '../../shared/offline'
import { closeLibrary, openLibrary, sendLibrary } from '../../shared/library'
import { t } from '../../shared/i18n'

export type AuthContextValue = {
  user: authApi.AuthUser | null
  initializing: boolean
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

const endSession = () =>
  authApi.logout().catch((error: { status?: number }) => {
    // Without a session, this device is logged out already.
    if (error.status !== 401) throw error
  })

/** What the pages remember of the account. */
function forgetTraces() {
  forgetImport()
  forgetVisits()
  forgetRequests()
}

let finishing: Promise<void> | undefined

/**
 * The app for phones has ended in the middle of a logout, and shows nothing of the account since
 * then. This also ends the session on the server. Without a connection it fails, and stays to do.
 */
function finishLogout(): Promise<void> {
  finishing ??= (async () => {
    if (!(await isLogoutUnfinished())) return
    forgetTraces()
    await endSession()
    endEarlyQuestions()
    await forgetAccount()
  })().finally(() => (finishing = undefined))
  return finishing
}

/** Otherwise the session of the account before would stay on the server for ever. */
const finishLogoutFirst = () =>
  finishLogout().catch(({ message }: Error) => {
    // Without the status, as this says nothing about the password or the code.
    throw new Error(
      t(
        'You are not logged in yet, because the last logout on this phone is not finished. Try again in a moment. {message}',
        { message }
      )
    )
  })

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<authApi.AuthUser | null>(null)
  const [initializing, setInitializing] = useState(true)

  useEffect(() => {
    let active = true
    authApi
      .me()
      .then(async (current) => {
        await openLibrary(current.id, current.email)
        if (active) {
          setUser(current)
        }
      })
      .catch(() => {
        if (active) {
          setUser(null)
        }
      })
      .finally(() => {
        if (active) {
          setInitializing(false)
        }
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const finish = () => void finishLogout().catch(() => undefined)
    finish()
    window.addEventListener('online', finish)
    return () => window.removeEventListener('online', finish)
  }, [])

  // The app for phones starts with the account of last time. If the session is over,
  // `SESSION_ENDED` shows the login.
  useNewerAnswer('/auth/me', () => {
    const isOver = watchLogouts()
    authApi.me().then(
      async (current) => {
        if (isOver()) return
        // The app ended in the middle of a login. What it kept is that of the account before.
        if (user?.id !== current.id) await keepFor(current.id)
        if (isOver()) return
        await openLibrary(current.id, current.email)
        if (isOver()) return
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

  // Earlier than the paint, so that nobody sees the names of photos of another account.
  useLayoutEffect(() => {
    if (!initializing) setImportOwner(user?.id ?? null)
  }, [initializing, user])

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
      await finishLogoutFirst()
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
      await finishLogoutFirst()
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
    await beginLogout()
    try {
      // What cannot be sent now stays on this device for the next login.
      await Promise.race([
        sendNow().then(sendLibrary),
        new Promise((done) => setTimeout(done, 3000)),
      ])
      await endSession()
    } catch (error) {
      await cancelLogout()
      throw error
    }
    endEarlyQuestions()
    // The app for phones can end at any moment, and then it must not start with this account.
    const forgotten = forgetAccount()
    await closeLibrary()
    await forgotten
    // Photos that were shared with Arciva, but not imported yet.
    await forgetSharedPhotos().catch(() => undefined)
    forgetTraces()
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
      login: handleLogin,
      signup: handleSignup,
      logout: handleLogout,
      noteChange,
    }),
    [user, initializing, handleLogin, handleSignup, handleLogout, noteChange]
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
