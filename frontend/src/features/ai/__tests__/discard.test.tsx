import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CullingBar } from '../../workspace/components/MobileComponents'
import { DiscardNote, openDiscard, PhotoDiscard } from '../discard'

afterEach(() => vi.unstubAllGlobals())

const show = (worth: object | null | undefined, onKeep?: () => void) => {
  vi.stubGlobal('fetch', async () => Response.json({ score: 20, rating: 1, parts: [], worth }))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DiscardNote assetId="one" onKeep={onKeep} />
    </QueryClientProvider>
  )
}

it('ends once the user has decided', () => {
  expect(openDiscard({ aiDiscard: true, rating: 0 })).toBe(true)
  expect(openDiscard({ aiDiscard: true, rating: 3 })).toBe(false)
  expect(openDiscard({ aiDiscard: true, picked: true })).toBe(false)
  expect(openDiscard({ aiDiscard: true, rejected: true })).toBe(false)
  // An older server says nothing.
  expect(openDiscard({ rating: 0 })).toBe(false)
})

it('is told apart from the X of the user', () => {
  render(<PhotoDiscard photo={{ aiDiscard: true }} />)
  expect(screen.getByRole('img', { name: 'AI suggests to delete it' })).toHaveClass('border-dashed')
})

it('says why, and can be ended', async () => {
  const keep = vi.fn()
  show(
    { missed: 5, reason: 'outdated', sentence: 'A timetable of last year.', suggested: true },
    keep
  )
  expect(await screen.findByText('Probably out of date')).toBeInTheDocument()
  expect(screen.getByText('A timetable of last year.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
  expect(keep).toHaveBeenCalledOnce()
})

it('copes with a reason that only a newer server knows', async () => {
  show({ missed: 5, reason: 'too-green', sentence: '', suggested: true })
  expect(await screen.findByText('You will hardly miss it')).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})

it('marks the button that rejects, but rejects nothing itself', () => {
  const change = vi.fn()
  const value = { rating: 0 as const, picked: false, rejected: false, tag: 'None' as const }
  render(<CullingBar value={value} suggestsDelete onChange={change} />)
  const button = screen.getByRole('button', { name: 'Reject. AI suggests to delete it' })
  expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(change).not.toHaveBeenCalled()
  fireEvent.click(button)
  expect(change).toHaveBeenCalledWith({ rejected: true })
})
