import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppearanceSettings from '../../components/AppearanceSettings'
import { ThemeProvider } from '../theme'

const FILES = import.meta.glob<string>(['/src/**/*.{ts,tsx,css}', '!**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

let deviceDark = false
const listeners = new Set<() => void>()
const setDevice = (dark: boolean) =>
  act(() => {
    deviceDark = dark
    listeners.forEach((listener) => listener())
  })
const theme = () => document.documentElement.dataset.theme
const show = () =>
  render(
    <ThemeProvider>
      <AppearanceSettings />
    </ThemeProvider>
  )

describe('theme', () => {
  beforeEach(() => {
    deviceDark = false
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return deviceDark
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }))
  })
  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('follows the device every time it changes', () => {
    show()
    expect(theme()).toBe('light')
    setDevice(true)
    expect(theme()).toBe('dark')
    setDevice(false)
    expect(theme()).toBe('light')
  })

  it('keeps a fixed theme until the device is followed again', () => {
    show()
    fireEvent.click(screen.getByLabelText('Dark'))
    expect(theme()).toBe('dark')
    cleanup()
    show()
    setDevice(false)
    expect(theme()).toBe('dark')
    fireEvent.click(screen.getByLabelText('System'))
    expect(theme()).toBe('light')
  })

  it('defines every color that is used in both themes', () => {
    const css = FILES['/src/index.css']
    const block = (start: string) => {
      const from = css.indexOf(`${start} {`)
      return css.slice(from, css.indexOf('}', from))
    }
    const names = (text: string, pattern: RegExp) =>
      new Set([...text.matchAll(pattern)].map((match) => match[1]))
    const light = names(block('\n:root'), /(--[\w-]+):/g)
    const dark = names(block(":root[data-theme='dark']"), /(--[\w-]+):/g)

    const sources = Object.values(FILES).join('\n')
    expect(light.size).toBeGreaterThan(40)
    // With a color as fallback: the theme is expected to define it.
    const used = names(sources, /var\((--[\w-]+),\s*(?:#|rgba?\()/g)
    expect([...used].filter((name) => !light.has(name))).toEqual([])
    // These are the same in both themes on purpose.
    const shared = ['--clay-400', '--clay-500']
    expect([...used].filter((name) => !dark.has(name) && !shared.includes(name))).toEqual([])
  })
})
