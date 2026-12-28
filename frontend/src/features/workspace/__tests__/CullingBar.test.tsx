import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { commonCulling, CullingBar } from '../components/MobileComponents'
import type { Photo } from '../types'

const photo = (values: Partial<Photo>) =>
  ({ rating: 0, tag: 'None', picked: false, rejected: false, ...values }) as Photo

it('shows only what all selected photos have in common', () => {
  const photos = [photo({ rating: 3, tag: 'Red', picked: true }), photo({ rating: 3, tag: 'Blue' })]
  expect(commonCulling(photos)).toEqual({
    rating: 3,
    tag: 'None',
    picked: false,
    rejected: false,
  })
  expect(commonCulling([])).toEqual({ rating: 0, tag: 'None', picked: false, rejected: false })
})

it('rates, and removes the rating with the same star', () => {
  const onChange = vi.fn()
  render(<CullingBar value={photo({ rating: 3 })} onChange={onChange} />)
  fireEvent.click(screen.getByRole('button', { name: 'Rate 4 stars' }))
  expect(onChange).toHaveBeenLastCalledWith({ rating: 4 })
  fireEvent.click(screen.getByRole('button', { name: 'Rate 3 stars' }))
  expect(onChange).toHaveBeenLastCalledWith({ rating: 0 })
  fireEvent.click(screen.getByRole('button', { name: 'Pick' }))
  expect(onChange).toHaveBeenLastCalledWith({ picked: true })
})

it('cannot be used without a selection', () => {
  render(<CullingBar value={commonCulling([])} disabled onChange={vi.fn()} />)
  for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
})

it('compares from the menu beside the number of selected photos', () => {
  const onCompare = vi.fn()
  render(
    <CullingBar
      value={commonCulling([])}
      position="2 of 12 selected"
      photoActions={{ selectedCount: 2, onCompare }}
      onChange={vi.fn()}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: 'Actions for these photos' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /Compare 2 photos/ }))
  expect(onCompare).toHaveBeenCalledOnce()
})
