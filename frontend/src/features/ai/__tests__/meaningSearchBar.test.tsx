import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { NoResults } from '../../workspace/components/Common'
import MeaningSearchBar from '../MeaningSearchBar'
import type { MeaningSearch } from '../useMeaningSearch'

const search: MeaningSearch = {
  unknown: 575,
  available: true,
  active: true,
  pending: false,
  photos: [],
  unanswered: false,
  error: null,
  conditions: [],
  takeBack: vi.fn(),
  problem: null,
  more: 0,
  ask: vi.fn(),
  leave: vi.fn(),
}

it('says how many photos it cannot find yet', () => {
  const { rerender } = render(<MeaningSearchBar meaning={search} />)
  expect(screen.getByText(/575 photos are not analyzed/)).toBeInTheDocument()
  rerender(<MeaningSearchBar meaning={{ ...search, unknown: 0 }} />)
  expect(screen.queryByText(/not analyzed/)).toBeNull()
})

it('shows what it read as a condition, which can be taken back', () => {
  const takeBack = vi.fn()
  const conditions = [{ id: 'date', label: 'June 2024' }]
  render(<MeaningSearchBar meaning={{ ...search, conditions, takeBack }} />)
  fireEvent.click(screen.getByRole('button', { name: 'Search without: June 2024' }))
  expect(takeBack).toHaveBeenCalledWith('date')
})

it('says when only the look of the photos counted', () => {
  const problem = 'The 5-hour limit is reached.'
  render(<MeaningSearchBar meaning={{ ...search, photos: ['one'], problem }} />)
  expect(screen.getByText(/limit is reached\. These photos were found by what/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
})

it('is offered when no photo has the words', () => {
  const ask = vi.fn()
  const { rerender } = render(<NoResults onReset={vi.fn()} onSearchMeaning={ask} />)
  fireEvent.click(screen.getByRole('button', { name: 'Search by meaning' }))
  expect(ask).toHaveBeenCalled()
  rerender(<NoResults onReset={vi.fn()} />)
  expect(screen.queryByRole('button', { name: 'Search by meaning' })).toBeNull()
})
