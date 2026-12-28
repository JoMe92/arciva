import type { ComponentProps } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickFixPanel } from '../components/QuickFixPanel'
import type * as Sliders from '../components/QuickFixSlider'
import { createDefaultQuickFixState, keepSame } from '../quickFixState'

const drawn = vi.hoisted(() => [] as string[])

vi.mock('../components/QuickFixSlider', async (load) => {
  const real = await load<typeof Sliders>()
  return {
    ...real,
    SliderControl: (props: ComponentProps<typeof real.SliderControl>) => {
      drawn.push(props.label)
      return <real.SliderControl {...props} />
    },
  }
})

/** The slider for the exposure, in the panel. */
function openPanel(onChange: () => void, onLive?: () => void) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <QuickFixPanel
          compact={false}
          hasSelection
          selectionCount={1}
          cropping={false}
          quickFixState={createDefaultQuickFixState()}
          onQuickFixChange={onChange}
          onQuickFixGroupReset={vi.fn()}
          onQuickFixGlobalReset={vi.fn()}
          onLiveStateChange={onLive}
          previewBusy={false}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>
  )
  fireEvent.click(screen.getByRole('tab', { name: 'Light' }))
  return screen.getByRole('slider', { name: 'Exposure' })
}

describe('while a slider moves', () => {
  beforeEach(() => window.localStorage.clear())

  it('draws only the tools whose values change', () => {
    const onChange = vi.fn()
    const onLive = vi.fn()
    const slider = openPanel(onChange, onLive)
    fireEvent.change(slider, { target: { value: '1' } })
    // The first movement also marks the tool and its part as changed.
    drawn.length = 0
    onLive.mockClear()
    fireEvent.change(slider, { target: { value: '2' } })

    expect(slider).toHaveValue('2')
    expect(onLive.mock.lastCall?.[0].exposure.exposure).toBeGreaterThan(0)
    expect(onChange).not.toHaveBeenCalled()
    expect(drawn).toContain('Exposure')
    expect(drawn.filter((label) => label === 'Exposure')).toHaveLength(1)
    for (const other of ['Temperature', 'Saturation', 'Sharpening', 'Amount'])
      expect(drawn).not.toContain(other)
  })

  it('makes one step to undo of a drag', () => {
    const onChange = vi.fn()
    const slider = openPanel(onChange)
    fireEvent.pointerDown(slider, { pointerId: 1 })
    fireEvent.change(slider, { target: { value: '2' } })
    // Both end the drag, before the panel is drawn again.
    act(() => {
      fireEvent.pointerUp(slider, { pointerId: 1 })
      fireEvent.blur(slider)
    })
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('keeps the values that did not change', () => {
    const before = createDefaultQuickFixState()
    const next = createDefaultQuickFixState()
    next.exposure.exposure = 1
    const kept = keepSame(before, next)
    expect(kept).toEqual(next)
    expect(kept.exposure).toBe(next.exposure)
    expect(kept.color).toBe(before.color)
    expect(kept.layers).toBe(before.layers)
  })
})
