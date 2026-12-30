import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import components from '../../../design-system/components.css?raw'
import page from '../../../index.css?raw'
import { formatSigned, SliderControl, type SliderControlProps } from '../components/QuickFixSlider'
import { roundSliders, tellAgain } from './roundedSliders'
import { quickFixStateFromApi, quickFixStateToPayload } from '../quickFixState'

function renderSlider(props: Partial<SliderControlProps>) {
  const onChange = vi.fn()
  render(
    <SliderControl
      label="Contrast"
      value={0}
      min={-1}
      max={1}
      disabled={false}
      onChange={onChange}
      {...props}
    />
  )
  return { onChange, slider: screen.getByRole('slider', { name: 'Contrast' }) as HTMLInputElement }
}

describe('SliderControl', () => {
  it('uses the checked track, fill and field colors when adjusting a value', () => {
    const { slider } = renderSlider({ value: 0.5 })
    expect(slider).toHaveClass('bg-slider-track', 'accent-slider-fill')
    expect(slider.style.backgroundImage).toContain('var(--slider-fill)')
    fireEvent.click(screen.getByRole('button', { name: /enter a number/ }))
    expect(screen.getByRole('textbox', { name: 'Contrast value' })).toHaveClass('field')
    expect(components.split('.field {')[1].split('}')[0]).toContain('var(--field-border)')
  })

  it('reserves a full touch target even for a single digit above the track', () => {
    renderSlider({})
    const value = screen.getByRole('button', { name: 'Contrast 0, enter a number' })
    expect(value.closest('.slider-values')?.parentElement).toHaveClass('pointer-coarse:h-control')

    // jsdom has no layout. Check both dimensions and the margin that used to cover the value.
    const targets = components.split('.slider-values > * {')[1].split('}')[0]
    expect(targets).toContain('min-width: var(--spacing-control)')
    expect(targets).toContain('min-height: var(--spacing-control)')
    const track = page.split(".touch-panel input[type='range'] {")[1].split('}')[0]
    expect(track).not.toMatch(/margin[^:]*:\s*-/)
  })

  it.each([false, true])('keeps both touch targets while typing (inline: %s)', (inline) => {
    renderSlider({ inline, value: 0.25 })
    const value = screen.getByRole('button', { name: 'Contrast +25, enter a number' })
    const reset = screen.getByRole('button', { name: 'Reset Contrast' })
    expect(value.parentElement).toHaveClass('slider-values')
    expect(reset.parentElement).toBe(value.parentElement)
    fireEvent.click(value)
    expect(screen.getByRole('textbox').parentElement).toBe(reset.parentElement)
  })

  it('puts the unedited value in the middle, whatever the range is', () => {
    const { slider, onChange } = renderSlider({ value: 1, min: 0.2, max: 2.5, center: 1 })
    expect(slider.value).toBe('0')
    expect(slider).toHaveAttribute('aria-valuetext', '0')
    expect(screen.queryByRole('button', { name: 'Reset Contrast' })).toBeNull()

    fireEvent.change(slider, { target: { value: '-100' } })
    fireEvent.change(slider, { target: { value: '100' } })
    fireEvent.change(slider, { target: { value: '50' } })
    expect(onChange.mock.calls).toEqual([[0.2], [2.5], [1.75]])
  })

  it('shows changes with a sign and resets a single value', () => {
    const { onChange } = renderSlider({ value: -0.35 })
    expect(screen.getByText('−35')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reset Contrast' }))
    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('starts at the left without a center', () => {
    const { slider } = renderSlider({ value: 0.5, min: 0, initial: 0.5 })
    expect(slider.min).toBe('0')
    expect(slider).toHaveAttribute('aria-valuetext', '50')
    expect(screen.queryByRole('button', { name: 'Reset Contrast' })).toBeNull()
  })
})

describe('small and large steps', () => {
  const press = (props: object, init: object) => {
    const { onChange, slider } = renderSlider(props)
    fireEvent.keyDown(slider, { key: 'ArrowRight', ...init })
    return onChange.mock.calls
  }

  it('moves ten steps with Shift, and a tenth of one with Alt', () => {
    expect(press({ value: 0.2 }, { shiftKey: true })).toEqual([[0.3]])
  })
  it('shows what was set with Alt', () => {
    expect(press({ value: 0.2 }, { altKey: true })).toEqual([[0.201]])
    cleanup()
    renderSlider({ value: 0.201 })
    expect(screen.getByText('+20.1')).toBeInTheDocument()
  })
  it('stops at the end, and leaves plain arrow keys to the browser', () => {
    expect(press({ value: 0.95 }, { shiftKey: true })).toEqual([[1]])
    cleanup()
    expect(press({ value: 0.2 }, {})).toEqual([])
  })
  it('follows the mouse slowly while Alt is held', () => {
    const { slider, onChange } = renderSlider({ value: 0.2 })
    // jsdom has no pointer events with these fields.
    const move = new MouseEvent('pointermove', { bubbles: true, altKey: true, buttons: 1 })
    fireEvent(slider, move)
    fireEvent.change(slider, { target: { value: '25' } })
    fireEvent.change(slider, { target: { value: '45' } })
    expect(onChange.mock.calls).toEqual([[0.2], [0.22]])
  })
  it('keeps what was set with Alt when the slider is released', () => {
    roundSliders()
    const onChange = vi.fn()
    const at = (value: number) => (
      <SliderControl label="Contrast" {...{ value, onChange }} min={-1} max={1} disabled={false} />
    )
    const { rerender } = render(at(0.2))
    rerender(at(0.201))
    const slider = screen.getByRole('slider', { name: 'Contrast' })
    expect(slider).toHaveValue('20')
    act(() => void tellAgain(slider))
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.change(slider, { target: { value: '21' } })
    expect(onChange.mock.calls).toEqual([[0.21]])
    vi.restoreAllMocks()
  })
})

describe('entering a number', () => {
  const enter = (text: string, key = 'Enter') => {
    fireEvent.click(screen.getByRole('button', { name: /enter a number/ }))
    const field = screen.getByRole('textbox', { name: 'Contrast value' })
    fireEvent.change(field, { target: { value: text } })
    fireEvent.keyDown(field, { key })
  }

  it('takes the number of the scale that is shown', () => {
    const { onChange } = renderSlider({ value: 1, min: 0.2, max: 2.5, center: 1 })
    enter('50')
    enter('-100')
    enter('900')
    enter('nothing')
    enter('20', 'Escape')
    expect(onChange.mock.calls).toEqual([[1.75], [0.2], [2.5]])
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it.each([
    [(value: number) => `${formatSigned(value, 2)} EV`, 5, '−1,5', -1.5],
    [(value: number) => `${formatSigned(value * 30)}°`, 1, '15', 0.5],
    [(value: number) => `${formatSigned(value * 30)}°`, 1, '90', 1],
  ])('reads other scales from their format', (format, end, text, value) => {
    const { onChange } = renderSlider({ min: -end, max: end, format })
    enter(text)
    expect(onChange.mock.calls[0][0]).toBeCloseTo(value, 2)
  })
})

it('keeps saturation and vibrance, and limits hues of earlier versions', () => {
  const color = { temperature: 0, tint: 0, saturation: -0.5, vibrance: 0.25 }
  const state = quickFixStateFromApi({ color, hsl: { red: { hue: 12, saturation: 0.1 } } })!
  expect(state.color).toEqual(color)
  expect(state.hsl.red).toEqual({ hue: 1, saturation: 0.1, luminance: 0 })
  expect(quickFixStateToPayload(state).color).toEqual(color)
})
