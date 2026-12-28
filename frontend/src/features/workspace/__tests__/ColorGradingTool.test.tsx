import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect, useRef, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ColorGradingTool } from '../components/ColorGradingTool'
import * as Wheel from '../components/ColorWheel'
import { goBackOnPage } from '../../../shared/back'
import { rememberGroup } from '../components/openGroups'
import type { SliderEvents } from '../components/QuickFixSlider'
import { createDefaultQuickFixState, type QuickFixColorGradingState } from '../quickFixState'

const plain = createDefaultQuickFixState().colorGrading

function show(initial: Partial<QuickFixColorGradingState> = {}, sliderEvents: SliderEvents = {}) {
  const latest = { current: { ...plain, ...initial } }
  function Host() {
    const [state, setState] = useState(latest.current)
    return (
      <ColorGradingTool
        state={state}
        // As the panel does it: every change copies the whole state.
        onChange={(updater) =>
          setState((prev) => (latest.current = updater(structuredClone(prev))))
        }
        disabled={false}
        sliderEvents={{ ...sliderEvents }}
      />
    )
  }
  render(<Host />)
  return latest
}

/** jsdom has no layout, so the wheel gets a place of 100 × 100 px. */
function wheel(name: string) {
  const element = screen.getByRole('slider', { name: `Color, ${name}` })
  element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect
  return element
}
const at = (clientX: number, clientY: number, pointerId = 1) => ({ clientX, clientY, pointerId })

beforeEach(() => rememberGroup('Color Grading', true))

describe('the four wheels', () => {
  it('are there at once, each with its brightness, and blending and balance once', () => {
    show()
    for (const name of ['Shadows', 'Midtones', 'Highlights', 'All']) {
      const group = within(screen.getByRole('group', { name }))
      expect(group.getByRole('slider', { name: `Color, ${name}` })).toBeInTheDocument()
      expect(group.getByRole('slider', { name: `Brightness, ${name}` })).toBeInTheDocument()
    }
    expect(screen.getAllByRole('slider', { name: 'Blending' })).toHaveLength(1)
    expect(screen.getAllByRole('slider', { name: 'Balance' })).toHaveLength(1)
  })

  it('take hue and saturation from a drag, as one step like a slider', () => {
    const events = { onPointerDown: vi.fn(), onPointerUp: vi.fn() }
    const state = show({}, events)
    fireEvent.pointerDown(wheel('Midtones'), at(75, 50))
    expect(state.current.midtones).toMatchObject({ hue: 90, saturation: 0.5 })
    fireEvent.pointerMove(wheel('Midtones'), at(50, 300))
    expect(state.current.midtones).toMatchObject({ hue: 180, saturation: 1 })
    fireEvent.pointerUp(wheel('Midtones'), at(50, 300))
    fireEvent.pointerMove(wheel('Midtones'), at(75, 50))
    expect(state.current.midtones).toMatchObject({ hue: 180, saturation: 1 })
    expect(events.onPointerDown).toHaveBeenCalledOnce()
    expect(events.onPointerUp).toHaveBeenCalledOnce()
    expect(state.current).toMatchObject({ shadows: plain.shadows, global: plain.global })
  })

  it('do not jump when the mark is touched, and ignore a second finger', () => {
    const state = show({ shadows: { hue: 90, saturation: 0.5, luminance: 0 } })
    fireEvent.pointerDown(wheel('Shadows'), { ...at(80, 50), pointerType: 'touch' })
    expect(state.current.shadows).toMatchObject({ hue: 90, saturation: 0.5 })
    fireEvent.pointerDown(wheel('Shadows'), at(10, 10, 2))
    fireEvent.pointerMove(wheel('Shadows'), at(10, 10, 2))
    expect(state.current.shadows).toMatchObject({ hue: 90, saturation: 0.5 })
    fireEvent.pointerMove(wheel('Shadows'), at(90, 50))
    expect(state.current.shadows).toMatchObject({ hue: 90, saturation: 0.7 })
  })

  it('keep the end of a drag that a slow device has not drawn yet', () => {
    const saved = vi.fn()
    // The panel saves what it has drawn last.
    function Panel() {
      const [state, setState] = useState(plain)
      const drawn = useRef(state)
      useEffect(() => {
        drawn.current = state
      }, [state])
      return (
        <ColorGradingTool
          state={state}
          onChange={setState}
          disabled={false}
          sliderEvents={{ onPointerUp: () => saved(drawn.current.shadows.saturation) }}
        />
      )
    }
    render(<Panel />)
    const dark = wheel('Shadows')
    fireEvent.pointerDown(dark, at(75, 50))
    act(() => {
      const event = (type: string, x: number) =>
        dark.dispatchEvent(new PointerEvent(type, { ...at(x, 50), bubbles: true }))
      event('pointermove', 80)
      event('pointermove', 95)
      event('pointerup', 95)
    })
    expect(saved).toHaveBeenCalledWith(0.9)
  })

  it('keep the hue when the mark crosses the middle', () => {
    const state = show({ shadows: { hue: 200, saturation: 0.5, luminance: 0 } })
    fireEvent.pointerDown(wheel('Shadows'), at(50, 5))
    fireEvent.pointerMove(wheel('Shadows'), at(5, 50))
    fireEvent.pointerMove(wheel('Shadows'), at(50, 50))
    expect(state.current.shadows).toMatchObject({ hue: 270, saturation: 0 })
  })

  it('draw only the one that changes', () => {
    const drawn = vi.spyOn(Wheel, 'ColorWheel')
    show()
    expect(drawn).toHaveBeenCalledTimes(4)
    drawn.mockClear()
    fireEvent.pointerDown(wheel('Highlights'), at(75, 50))
    fireEvent.pointerMove(wheel('Highlights'), at(80, 50))
    fireEvent.change(screen.getByRole('slider', { name: 'Balance' }), { target: { value: 20 } })
    expect(drawn.mock.calls.map(([{ label }]) => label)).toEqual([
      'Color, Highlights',
      'Color, Highlights',
    ])
    drawn.mockRestore()
  })

  it('are reset one at a time, with their brightness', () => {
    const tint = { hue: 40, saturation: 0.3, luminance: 0.2 }
    const state = show({ shadows: tint, highlights: tint })
    expect(screen.getByRole('button', { name: 'Reset Midtones' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Reset Shadows' }))
    expect(state.current).toMatchObject({ shadows: plain.shadows, highlights: tint })
  })

  it('get the focus when a key reset them, as the button is gone', () => {
    show({ shadows: { hue: 40, saturation: 0.3, luminance: 0 } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset Shadows' }), { detail: 0 })
    expect(screen.getByRole('slider', { name: 'Color, Shadows' })).toHaveFocus()
  })
})

describe('the keys of a wheel', () => {
  it('turn the hue and change the saturation, ten times as far with Shift', () => {
    const onKeyDown = vi.fn()
    window.addEventListener('keydown', onKeyDown)
    const state = show({ global: { hue: 355, saturation: 0.5, luminance: 0 } })
    const all = wheel('All')
    expect(all).toHaveAttribute('tabindex', '0')
    fireEvent.keyDown(all, { key: 'ArrowRight' })
    fireEvent.keyDown(all, { key: 'ArrowUp' })
    expect(state.current.global).toMatchObject({ hue: 356, saturation: 0.51 })
    fireEvent.keyDown(all, { key: 'ArrowRight', shiftKey: true })
    fireEvent.keyDown(all, { key: 'ArrowDown', shiftKey: true })
    expect(state.current.global).toMatchObject({ hue: 6, saturation: 0.41 })
    expect(all).toHaveAttribute('aria-valuetext', 'Hue 6°, saturation 41')
    // The same keys lead to the next photo.
    expect(onKeyDown).not.toHaveBeenCalled()
    window.removeEventListener('keydown', onKeyDown)
  })
})

describe('the large wheel', () => {
  it('has hue and saturation as numbers that can be typed', () => {
    const state = show()
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge Highlights' }))
    const enter = (name: RegExp, value: string) => {
      fireEvent.click(screen.getByRole('button', { name }))
      const field = screen.getByRole('textbox')
      fireEvent.change(field, { target: { value } })
      fireEvent.keyDown(field, { key: 'Enter' })
    }
    enter(/^Hue 0°/, '210')
    enter(/^Saturation 0/, '35')
    expect(state.current.highlights).toMatchObject({ hue: 210, saturation: 0.35 })
    enter(/^Hue 210°/, '500')
    enter(/^Saturation 35/, '150')
    expect(state.current.highlights).toMatchObject({ hue: 360, saturation: 1 })
  })

  it('takes the place of the four, and gives the focus back to the name', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge Midtones' }))
    expect(screen.getAllByRole('slider', { name: /^Color/ })).toHaveLength(1)
    const back = screen.getByRole('button', { name: 'All wheels' })
    expect(back).toHaveFocus()
    act(() => back.click())
    expect(screen.getAllByRole('slider', { name: /^Color/ })).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Enlarge Midtones' })).toHaveFocus()
  })

  it('ends when the phone goes back, which stays in the photo', () => {
    show()
    expect(goBackOnPage()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge Midtones' }))
    act(() => expect(goBackOnPage()).toBe(true))
    expect(screen.getAllByRole('slider', { name: /^Color/ })).toHaveLength(4)
  })

  it('ends with Escape, which does not leave the photo as well', () => {
    const onKeyDown = vi.fn()
    window.addEventListener('keydown', onKeyDown)
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge Midtones' }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'All wheels' }), { key: 'Escape' })
    expect(screen.getAllByRole('slider', { name: /^Color/ })).toHaveLength(4)
    expect(onKeyDown).not.toHaveBeenCalled()
    window.removeEventListener('keydown', onKeyDown)
  })
})
