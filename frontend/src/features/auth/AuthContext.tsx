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
import { endEarlyQuestions, watchLogouts } from '../../shared/api/early'
import { SESSION_ENDED } from '../../shared/api/request'
import { canBeAlone, disconnectServer, isNative } from '../../shared/native'
import { untilNextTry } from '../../shared/api/server'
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
import {
  beforeLogout,
  bringHere,
  closeLibrary,
  openLibrary,
  partLibrary,
  sendLibrary,
  type BeforeLogout,
  type Goodbye,
} from '../../shared/library'
import { t } from '../../shared/i18n'
import { ImageHistory, RecentImages } from '../../shared/recentImages'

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

const LogoutDialog = React.lazy(() => import('./LogoutDialog'))

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<authApi.AuthUser | null>(null)
  const [initializing, setInitializing] = useState(true)
  const [leaving, setLeaving] = useState<(BeforeLogout & { email: string }) | null>(null)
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

  // Earlier than the paint, so that nobody sees the names of photos of another account, or what
  // it has written to the assistant.
  const account = user?.id ?? null
  // Old load events can only write to the previous account's history.
  const history = useMemo(() => new RecentImages(account), [account])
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

  const endLogin = useCallback(
    async (goodbye: Goodbye): Promise<string | null> => {
      await beginLogout()
      try {
        // What cannot be sent now stays on this device for the next login.
        await Promise.race([
          sendNow().then(sendLibrary),
          new Promise((done) => setTimeout(done, 3000)),
        ])
        // While the server still answers. Without it, the login does not end.
        if (goodbye === 'phone') await bringHere()
        await endSession()
      } catch (error) {
        await cancelLogout()
        throw error
      }
      endEarlyQuestions()
      // While the app still knows whose library it is. Should it fail, the library stays locked.
      const problem =
        goodbye === 'locked'
          ? null
          : await partLibrary(goodbye).then(
              () => null,
              ({ message }: Error) =>
                t(
                  'The library of this phone could not be changed as you wanted. What is left of it is locked. {message}',
                  { message }
                )
            )
      // The app for phones can end at any moment, and then it must not start with this account.
      const forgotten = forgetAccount()
      await closeLibrary()
      await forgotten
      // Photos that were shared with Arciva, but not imported yet.
      await forgetSharedPhotos().catch(() => undefined)
      forgetTraces()
      queryClient.clear()
      setUser(null)
      if (problem) return problem
      // The app opens again, with the library of the phone.
      if (goodbye === 'phone')
        return disconnectServer(true).then(
          () => null,
          ({ message }: Error) =>
            t(
              'The app could not leave the server, so nobody sees the library of this phone for now. Nothing of it is lost: it comes back when you log in to this account again. {message}',
              { message }
            )
        )
      return null
    },
    [queryClient]
  )

  /** Asks first if the phone has a library to decide about. */
  const handleLogout = useCallback(async () => {
    const library = canBeAlone() ? await beforeLogout().catch(() => null) : null
    if (library?.photos || library?.unsent) setLeaving({ ...library, email: user?.email ?? '' })
    else await endLogin('locked')
  }, [endLogin, user])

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

  return (
    <AuthContext.Provider value={value}>
      <ImageHistory value={history}>{children}</ImageHistory>
      {leaving ? (
        <React.Suspense fallback={null}>
          <LogoutDialog
            email={leaving.email}
            library={leaving}
            onLogout={endLogin}
            onClose={() => setLeaving(null)}
          />
        </React.Suspense>
      ) : null}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
