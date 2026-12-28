import { lazy, Suspense } from 'react'
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import Splash, { PageLoading } from '../Splash'

it('says that a page is on its way, until it is there', async () => {
  let arrive = (_: { default: () => React.JSX.Element }) => {}
  const Page = lazy(() => new Promise<{ default: () => React.JSX.Element }>((r) => (arrive = r)))
  render(
    <Suspense fallback={<PageLoading />}>
      <Page />
    </Suspense>
  )
  expect(screen.getByRole('status')).toHaveTextContent('Loading…')
  arrive({ default: () => <h1>Library</h1> })
  expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument()
  expect(screen.queryByRole('status')).toBeNull()
})

it('goes on with the sign of the start instead of fading in again (FB-14)', async () => {
  // The sign of the test before is forgotten.
  await new Promise((done) => setTimeout(done, 150))
  vi.useFakeTimers()
  const { rerender } = render(<Splash />)
  expect(screen.getByRole('status').style.animationDelay).toBe('')
  vi.advanceTimersByTime(700)
  rerender(<PageLoading />)
  expect(screen.getByRole('status')).toHaveStyle({ animationDelay: '-400ms' })
  vi.useRealTimers()
})
