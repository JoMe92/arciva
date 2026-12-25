import React from 'react'
import { styleSystemBars } from './native'
import { t } from './i18n'

export type ThemeMode = 'light' | 'dark'
export type ThemePreference = ThemeMode | 'system'

const STORAGE_KEY = 'arciva-theme-mode'
const DARK_QUERY = '(prefers-color-scheme: dark)'
/** Color of the browser bar, the same as `--surface`. */
const BAR_COLOR: Record<ThemeMode, string> = { light: '#ffffff', dark: '#181613' }

type ThemeContextValue = {
  mode: ThemeMode
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null)

const readPreference = (): ThemePreference => {
  const stored = window.localStorage.getItem(STORAGE_KEY)
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

const systemQuery = () =>
  typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null

const systemPrefersDark = () => systemQuery()?.matches ?? false

const subscribeToSystem = (onChange: () => void) => {
  const query = systemQuery()
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

const resolveMode = (preference: ThemePreference, systemDark: boolean): ThemeMode =>
  preference === 'system' ? (systemDark ? 'dark' : 'light') : preference

const applyMode = (mode: ThemeMode) => {
  document.documentElement.dataset.theme = mode
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[mode])
  styleSystemBars(mode)
}

/** Sets the theme before anything is drawn. */
export const primeTheme = () => applyMode(resolveMode(readPreference(), systemPrefersDark()))

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preference, setPreferenceState] = React.useState(readPreference)
  const systemDark = React.useSyncExternalStore(subscribeToSystem, systemPrefersDark)
  const mode = resolveMode(preference, systemDark)

  React.useLayoutEffect(() => applyMode(mode), [mode])

  const setPreference = React.useCallback((next: ThemePreference) => {
    if (next === 'system') window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, next)
    setPreferenceState(next)
  }, [])

  const value = React.useMemo(
    () => ({ mode, preference, setPreference }),
    [mode, preference, setPreference]
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export const useTheme = () => {
  const ctx = React.useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return ctx
}
