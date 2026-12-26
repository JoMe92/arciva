import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { fetchOriginalsPlace, type OriginalsState } from '../../../shared/api/processing'
import TakenOverNotice from '../TakenOverNotice'

vi.mock('../../../shared/api/processing', () => ({ fetchOriginalsPlace: vi.fn() }))

const show = (state: OriginalsState) => {
  vi.mocked(fetchOriginalsPlace).mockResolvedValue({ chosen: true, state, folder: null })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TakenOverNotice />
    </QueryClientProvider>
  )
}

it('tells that another computer is the server now', async () => {
  show('taken_over')
  expect(await screen.findByRole('alert')).toHaveTextContent(/accepts no changes/)
  fireEvent.click(screen.getByRole('button', { name: 'Close message' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('says nothing about a drive that is only gone', async () => {
  show('not_connected')
  await waitFor(() => expect(fetchOriginalsPlace).toHaveBeenCalled())
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
