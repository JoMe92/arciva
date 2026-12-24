import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { formatSigned, SliderControl, type SliderControlProps } from '../components/QuickFixSlider'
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
