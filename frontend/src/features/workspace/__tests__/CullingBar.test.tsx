import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import de from '../../../locales/de'
import { setTexts } from '../../../shared/i18n'
import { commonCulling, CullingBar, MobileGridToolbar } from '../components/MobileComponents'
import type { Photo } from '../types'

afterEach(() => setTexts({}))

const photo = (values: Partial<Photo>) =>
  ({ rating: 0, tag: 'None', picked: false, rejected: false, ...values }) as Photo

it('keeps the selection count and comparison slot in place as the second photo is tapped', () => {
  setTexts(de.texts, de.fromServer)
  const onCompare = vi.fn()
  const toolbar = (selectedCount: number) => (
    <MobileGridToolbar
      selecting
      selectedCount={selectedCount}
      count={54}
      missing=""
      filters={null}
      onSelectAll={vi.fn()}
      onToggleSelecting={vi.fn()}
      onCompare={selectedCount === 2 ? onCompare : undefined}
    />
  )
  const view = render(toolbar(1))
  const count = screen.getByText('1 ausgewählt')
  const compare = screen.getByRole('button', { name: 'Vergleichen' })
  expect(count).toHaveClass('max-sm:basis-full')
  expect(compare).toBeDisabled()
  view.rerender(toolbar(2))
  expect(screen.getByText('2 ausgewählt')).toBe(count)
  expect(compare).toBeEnabled()
  fireEvent.click(compare)
  expect(onCompare).toHaveBeenCalledOnce()
  view.rerender(toolbar(5))
  expect(compare).toBeDisabled()
})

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

it('keeps all five touch targets separate from the AI suggestion', () => {
  const onChange = vi.fn()
  const onUseSuggestion = vi.fn()
  render(
    <CullingBar
      value={photo({})}
      suggestion={{ rating: 4, pick: true }}
      onUseSuggestion={onUseSuggestion}
      onChange={onChange}
    />
  )

  const rating = screen.getByRole('group', { name: 'Rating' })
  const stars = within(rating).getAllByRole('button')
  expect(stars).toHaveLength(5)
  for (const star of stars) {
    expect(star).toHaveClass('size-rating', 'shrink-0')
    expect(star).toHaveAttribute('aria-pressed', 'false')
  }
  fireEvent.click(stars[3])
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ rating: 4 })
  expect(onUseSuggestion).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /AI suggests 4 stars and a pick/ }))
  expect(onUseSuggestion).toHaveBeenCalledOnce()
})

it('names both flags and keeps the selected state on their buttons', () => {
  render(<CullingBar value={photo({ picked: true })} onChange={vi.fn()} />)
  for (const name of ['Pick', 'Reject']) {
    const button = screen.getByRole('button', { name })
    expect(button).toHaveTextContent(name)
    expect(button).toHaveAttribute('title', name)
    expect(button).toHaveAttribute('aria-pressed', String(name === 'Pick'))
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  }
})

it('keeps both flag targets while their words come and go on resize (SCREEN-5, BTN-8)', () => {
  const measures = new Map<Element, () => void>()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe: (element: Element) => void
      constructor(measure: () => void) {
        this.observe = (element) => measures.set(element, measure)
      }
      disconnect() {}
    }
  )
  try {
    const onChange = vi.fn()
    render(<CullingBar value={photo({})} position="1 of 54" onChange={onChange} />)
    const pick = screen.getByRole('button', { name: 'Pick' })
    const reject = screen.getByRole('button', { name: 'Reject' })
    const pair = pick.parentElement!
    expect(pair).toContainElement(reject)
    for (const width of [262, 88, 256]) {
      Object.defineProperty(pair, 'clientWidth', { configurable: true, value: width })
      act(() => measures.get(pair)!())
      for (const button of [pick, reject]) {
        expect(button).toHaveClass('size-rating', 'shrink-0')
        expect(button.querySelector('span')?.classList.contains('hidden')).toBe(width < 256)
      }
      fireEvent.click(pick)
      expect(onChange).toHaveBeenLastCalledWith({ picked: true })
      fireEvent.click(reject)
      expect(onChange).toHaveBeenLastCalledWith({ rejected: true })
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps the German word for Reject in the name and title with an AI suggestion', () => {
  setTexts(de.texts)
  render(<CullingBar value={photo({})} suggestsDelete onChange={vi.fn()} />)
  const name = 'Aussortieren. KI schlägt vor, es zu löschen'
  const reject = screen.getByRole('button', { name })
  expect(reject).toHaveTextContent('Aussortieren')
  expect(reject).toHaveAttribute('title', name)
  expect(screen.getByRole('button', { name: 'Behalten' })).toHaveTextContent('Behalten')
})

it('cannot be used without a selection', () => {
  render(<CullingBar value={commonCulling([])} disabled onChange={vi.fn()} />)
  for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
})

it('leaves the position to the header on a wide, short screen (LAY-1)', () => {
  vi.stubGlobal('innerWidth', 1100)
  vi.stubGlobal('innerHeight', 430)
  try {
    render(<CullingBar value={photo({})} position="2 of 12" onChange={vi.fn()} />)
    expect(screen.queryByText('2 of 12')).toBeNull()
    vi.stubGlobal('innerHeight', 500)
    fireEvent(window, new Event('resize'))
    expect(screen.getByText('2 of 12')).toBeInTheDocument()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps one action for the suggested ratings when the bar wraps (LAY-1)', () => {
  const use = vi.fn()
  render(
    <CullingBar value={photo({})} suggested={2} onUseSuggestion={use} onChange={vi.fn()} />
  )
  const action = screen.getByRole('button', { name: 'Use AI ratings for 2 photos' })
  expect(action.closest('fieldset')).toHaveClass('@container')
  fireEvent.click(action)
  expect(use).toHaveBeenCalledOnce()
})

it('compares from the menu beside the number of selected photos', () => {
  const onCompare = vi.fn()
  render(
    <CullingBar
      value={commonCulling([])}
      position="7 of 12"
      showSelection
      photoActions={{ selectedCount: 2, onCompare }}
      onChange={vi.fn()}
    />
  )
  expect(screen.getByText('7 of 12')).toBeInTheDocument()
  expect(screen.getByText('2 selected')).toHaveAttribute('aria-live', 'polite')
  fireEvent.click(screen.getByRole('button', { name: 'Actions for these photos' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /Compare 2 photos/ }))
  expect(onCompare).toHaveBeenCalledOnce()
})
