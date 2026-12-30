import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_WIDTH, useNarrowPage, usePageFrom, useRoomBesideAgent } from '../agentSize'

vi.mock('../../ai/useAi', () => ({ useAi: () => ({ data: { enabled: true } }) }))
vi.mock('../agentStore', () => ({ useAgentOpen: () => true }))

afterEach(() => {
  document.documentElement.style.fontSize = ''
  vi.unstubAllGlobals()
})

it('measures names in the space left by the chat, keeping panel widths in pixels (LAY-13)', () => {
  const room = 1600 - DEFAULT_WIDTH
  vi.stubGlobal('innerWidth', 1600)
  vi.stubGlobal('innerHeight', 900)
  document.documentElement.style.fontSize = '16px'
  const { result } = renderHook(() => ({
    room: useRoomBesideAgent(),
    narrow: useNarrowPage(),
    named: usePageFrom(1180),
  }))
  const resize = (size: number) => {
    document.documentElement.style.fontSize = `${size}px`
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
  }
  expect(result.current).toEqual({ room, narrow: false, named: true })
  resize(20)
  expect(result.current).toEqual({ room, narrow: true, named: false })
  resize(32)
  expect(result.current).toEqual({ room: null, narrow: false, named: false })
  resize(16)
  expect(result.current).toEqual({ room, narrow: false, named: true })
})
