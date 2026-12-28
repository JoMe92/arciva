import { act, configure, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { expectChanges } from '../../../shared/hooks/useChanges'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

configure({ asyncUtilTimeout: 20_000 })
vi.setConfig({ testTimeout: 60_000 })

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('takes a photo away that was merged into another one right after the list was loaded', async () => {
  const photos = [file('one'), file('two')]
  // The server tells about a photo that is gone at the next question.
  const answers = [
    { items: [], total: 2 },
    { items: [file('ghost')], total: 3 },
    // The list is loaded for this one, so the next difference comes soon after it.
    { items: [], total: 3, complete: false },
    { items: [file('ghost')], total: 2 },
  ]
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const questions: string[] = []
  await openSmallProject(photos, {
    answer: (pathname) => {
      if (!pathname.endsWith('/assets/changes')) return
      const next = answers[Math.min(questions.length, answers.length - 1)]
      questions.push(pathname)
      return { until: 'now', complete: true, processing: 0, developing: 0, ...next }
    },
  })
  const ghost = () => screen.queryAllByRole('button', { name: /ghost/ })
  for (let times = 0; times < 3; times += 1) {
    const before = questions.length
    act(() => expectChanges())
    await act(() => vi.advanceTimersByTimeAsync(1_500))
    await waitFor(() => expect(questions.length).toBeGreaterThan(before))
  }
  expect(ghost().length).toBeGreaterThan(0)
  // Much sooner than the next question of a page where nothing happens, after 30 seconds.
  await act(() => vi.advanceTimersByTimeAsync(16_000))
  await waitFor(() => expect(ghost()).toHaveLength(0))
})
