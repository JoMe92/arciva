import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fitGridSize, fitPanels, usePanelWidth, type Side } from '../panelFit'
import { computeCols } from '../utils'

const left = { open: true, width: 260, min: 240 }
const right = { open: true, width: 320, min: 320 }
const fit = (room: number | null, asked: Side | null = null, l = left, r = right) =>
  fitPanels(room, l, r, 56, asked)

describe('fitPanels', () => {
  it('keeps what the user has chosen while there is room', () => {
    expect(fit(null)).toEqual({ left: 260, right: 320 })
    expect(fit(2 * (260 + 320))).toEqual({ left: 260, right: 320 })
  })

  it.each([
    // Window, assistant, width for photos, columns with the default thumbnails.
    [1440, 380, 660, 4],
    [1440, 720, 584, 3],
    [1024, 380, 508, 3],
    [1024, 512, 376, 2],
  ])('makes room for photos at %i px with %i px of chat', (screen, chat, width, columns) => {
    // Start with both panels open, even on a small desktop with saved preferences.
    const room = screen - chat - 2 * 12
    const panels = fit(room)
    const photos = room - (panels.left ?? 56) - (panels.right ?? 56)
    expect(photos).toBe(width)
    const { size } = fitGridSize(photos, 12, null, true)
    expect(computeCols(photos - 2 * 12, size, 12)).toBe(columns)
  })

  it('sets the left panel aside first, then narrows the right one, then sets both aside', () => {
    expect(fit(800)).toEqual({ left: null, right: 320 })
    const wide = { ...right, width: 460 }
    expect(fit(800, null, left, wide)).toEqual({ left: null, right: 344 })
    expect(fit(616)).toEqual({ left: null, right: null })
    expect(fit(null, null, left, wide)).toEqual({ left: 260, right: 460 })
  })

  it('shows one panel on request, in place of the other', () => {
    expect(fit(488, 'right')).toEqual({ left: null, right: 320 })
    expect(fit(700, 'left')).toEqual({ left: 260, right: null })
  })

  it('leaves closed panels closed', () => {
    const closed = { open: false }
    expect(fit(500, null, { ...left, ...closed }, { ...right, ...closed })).toEqual({
      left: null,
      right: null,
    })
  })
})

it('keeps the chosen thumbnail size beside the assistant and when the project widens again', () => {
  expect(fitGridSize(836, 12, null, false).size).toBe(190)
  expect(fitGridSize(660, 12, 208, true).size).toBe(208)
  expect(fitGridSize(836, 12, 208, false).size).toBe(208)
})

it('only saves a deliberate resize, even when the assistant is already open on arrival', () => {
  const key = 'workspace:right-width'
  localStorage.setItem(key, '460')
  const write = vi.spyOn(Storage.prototype, 'setItem')
  try {
    const { result, rerender } = renderHook(
      (room: number | null) => {
        const [width, resize] = usePanelWidth(key, 320, 320, 560)
        return { shown: fit(room, null, left, { ...right, width }).right, resize }
      },
      { initialProps: 800 as number | null }
    )
    expect(result.current.shown).toBe(344)
    rerender(488)
    expect(result.current.shown).toBeNull()
    rerender(null)
    expect(result.current.shown).toBe(460)
    expect(write).not.toHaveBeenCalled()
    act(() => result.current.resize(400))
    expect(localStorage.getItem(key)).toBe('400')
  } finally {
    write.mockRestore()
    localStorage.removeItem(key)
  }
})
