import { lazy, Suspense } from 'react'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import PageLoading from '../PageLoading'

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
