import { act, configure, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))
// The whole page takes its time on a busy computer.
configure({ asyncUtilTimeout: 20_000 })
vi.setConfig({ testTimeout: 90_000 })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const key = (name: string, init = {}) =>
  act(async () => void fireEvent.keyDown(document.body, { key: name, ...init }))
const badges = () => screen.queryAllByRole('img', { name: 'AI suggests to delete it' })

it('marks a photo that could go, until the user rates it', async () => {
  await openSmallProject([file('old'), file('good')], {
    answer: (pathname) =>
      pathname === '/v1/ai/suggestions' && {
        old: { rating: 1, pick: false, discard: true },
        good: { rating: 3, pick: false },
      },
  })
  await waitFor(() => expect(badges().length).toBeGreaterThan(0))
  await key('3')
  await waitFor(() => expect(badges()).toEqual([]))
})

it('says why in the info, and lets the user keep the photo and take that back', async () => {
  // Not that of the test above, whose stars still wait to be sent.
  const suggestion = { rating: 1, pick: false, discard: true }
  const sent: unknown[] = []
  await openSmallProject([file('plan')], {
    answer: (pathname, init) => {
      if (pathname === '/v1/features') return { features: ['phone-ai'] }
      if (pathname === '/v1/assets/keep') {
        const body = JSON.parse(String(init?.body))
        sent.push(body)
        suggestion.discard = !body.keep
        return { changed: body.asset_ids }
      }
      if (pathname === '/v1/ai/suggestions') return { plan: suggestion }
      if (pathname.startsWith('/v1/ai/photos/'))
        return {
          score: 20,
          rating: 1,
          pick: false,
          intent: null,
          parts: [],
          improve: [],
          judge: null,
          judged_at: null,
          worth: { missed: 3, reason: 'outdated', sentence: 'An old plan.', suggested: true },
        }
      return undefined
    },
  })
  await key('d')
  await key('i')
  expect(await screen.findByText('An old plan.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
  await waitFor(() => expect(screen.queryByText('An old plan.')).toBeNull())
  expect(badges()).toEqual([])
  expect(sent).toEqual([{ asset_ids: ['plan'], keep: true }])
  await screen.findByText(/^1 photo kept\./)
  await key('z', { ctrlKey: true })
  await waitFor(() => expect(sent.at(-1)).toEqual({ asset_ids: ['plan'], keep: false }))
  expect(await screen.findByText('An old plan.')).toBeInTheDocument()
})

it('shows the suggestion again if the photo could not be kept', async () => {
  let offline = false
  await openSmallProject([file('dull')], {
    answer: (pathname) => {
      if (pathname === '/v1/features') return { features: ['phone-ai'] }
      if (offline) throw new TypeError('Failed to fetch')
      if (pathname === '/v1/ai/suggestions')
        return { dull: { rating: 1, pick: false, discard: true } }
      if (pathname.startsWith('/v1/ai/photos/'))
        return {
          ...{ score: 20, rating: 1, pick: false, intent: null, parts: [], improve: [] },
          ...{ judge: null, judged_at: null },
          worth: { missed: 3, reason: 'outdated', sentence: 'A dull one.', suggested: true },
        }
      return undefined
    },
  })
  await key('d')
  await key('i')
  await screen.findByText('A dull one.')
  offline = true
  fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
  await screen.findByText(/^The photos could not be changed/)
  expect(await screen.findByText('A dull one.')).toBeInTheDocument()
})
