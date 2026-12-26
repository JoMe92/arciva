import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { changeMe } from '../../../shared/api/auth'
import { useAnalogTools } from '../useAnalogTools'

const auth = vi.hoisted(() => ({
  user: {} as { analog_tools?: boolean },
  noteChange: vi.fn(),
}))
vi.mock('../AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../../../shared/api/auth', () => ({ changeMe: vi.fn() }))

beforeEach(() => vi.clearAllMocks())

it('shows the change at once, and takes it back if it was not saved', async () => {
  auth.user = { analog_tools: false }
  const { result } = renderHook(() => useAnalogTools())
  expect(result.current.analogTools).toBe(false)
  await act(async () => result.current.changeAnalogTools?.(true))
  expect(auth.noteChange.mock.calls).toEqual([[{ analog_tools: true }]])

  vi.mocked(changeMe).mockRejectedValueOnce(new Error('offline'))
  await expect(result.current.changeAnalogTools?.(true)).rejects.toThrow('offline')
  expect(auth.noteChange).toHaveBeenLastCalledWith({ analog_tools: false })
})

it('leaves the tools as they were on a server that cannot hide them', () => {
  auth.user = {}
  const { result } = renderHook(() => useAnalogTools())
  expect(result.current).toEqual({ analogTools: true, changeAnalogTools: undefined })
})
