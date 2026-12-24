import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

beforeEach(() => {
  window.localStorage.clear()
  vi.resetModules()
})

it('follows the theme until the user chooses', async () => {
  const { applyPhotoGround } = await import('../photoGround')
  applyPhotoGround()
  expect(document.documentElement.dataset.photoGround).toBe('auto')
})

it('keeps the choice on this device', async () => {
  const { setPhotoGround, usePhotoGround } = await import('../photoGround')
  const { result } = renderHook(() => usePhotoGround())
  act(() => setPhotoGround('dark'))
  expect(result.current).toBe('dark')

  vi.resetModules()
  delete document.documentElement.dataset.photoGround
  const reopened = await import('../photoGround')
  reopened.applyPhotoGround()
  expect(document.documentElement.dataset.photoGround).toBe('dark')
})
