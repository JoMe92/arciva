import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SliderControl, type SliderControlProps } from '../components/QuickFixSlider'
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
    expect(screen.getByRole('button', { name: 'Reset Contrast' })).toBeDisabled()

    fireEvent.change(slider, { target: { value: '-100' } })
    fireEvent.change(slider, { target: { value: '100' } })
    fireEvent.change(slider, { target: { value: '50' } })
    expect(onChange.mock.calls).toEqual([[0.2], [2.5], [1.75]])
  })

  it('shows changes with a sign and resets a single value', () => {
    const { onChange } = renderSlider({ value: -0.35 })
    const reset = screen.getByRole('button', { name: 'Reset Contrast' })
    expect(reset).toHaveTextContent('−35')
    fireEvent.click(reset)
    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('starts at the left without a center', () => {
    const { slider } = renderSlider({ value: 0.5, min: 0, initial: 0.5 })
    expect(slider.min).toBe('0')
    expect(slider).toHaveAttribute('aria-valuetext', '50')
    expect(screen.getByRole('button', { name: 'Reset Contrast' })).toBeDisabled()
  })
})

it('keeps saturation and vibrance, and limits hues of earlier versions', () => {
  const color = { temperature: 0, tint: 0, saturation: -0.5, vibrance: 0.25 }
  const state = quickFixStateFromApi({ color, hsl: { red: { hue: 12, saturation: 0.1 } } })!
  expect(state.color).toEqual(color)
  expect(state.hsl.red).toEqual({ hue: 1, saturation: 0.1, luminance: 0 })
  expect(quickFixStateToPayload(state).color).toEqual(color)
})
