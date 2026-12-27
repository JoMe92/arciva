import { afterEach, expect, it, vi } from 'vitest'
import { ariaKeys, keyLabel } from '../keyboard'

const on = (platform: string) =>
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue(platform)
afterEach(() => vi.restoreAllMocks())

it('writes Cmd on a Mac, also in German', () => {
  on('MacIntel')
  expect(keyLabel('Undo (Ctrl+Z)')).toBe('Undo (Cmd+Z)')
  expect(keyLabel('Rückgängig (Strg+Z)')).toBe('Rückgängig (Cmd+Z)')
  expect(ariaKeys('Strg + Umschalt + G')).toBe('Meta+Shift+G')
})

it('leaves the keys of other computers as they are', () => {
  on('Win32')
  expect(keyLabel('Strg + Z')).toBe('Strg + Z')
  expect(ariaKeys('Strg + Umschalt + G')).toBe('Control+Shift+G')
  expect(ariaKeys('Ctrl + A')).toBe('Control+A')
})
