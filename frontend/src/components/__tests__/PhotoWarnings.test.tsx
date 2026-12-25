import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { reprocessAsset, type AssetStatus } from '../../shared/api/assets'
import PhotoWarnings from '../PhotoWarnings'

vi.mock('../../shared/api/assets', () => ({ reprocessAsset: vi.fn() }))

const show = (codes: string[], status: AssetStatus = 'READY') =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PhotoWarnings assetId="a" status={status} codes={codes} />
    </QueryClientProvider>
  )

it('says why there is no picture, and reads the file again', async () => {
  vi.mocked(reprocessAsset).mockRejectedValueOnce(new Error('Nobody is there'))
  show(['EXIF_UNAVAILABLE', 'DERIVATIVES_FAILED', 'EMPTY_FILE'])
  expect(screen.getByText(/The file is empty/)).toBeInTheDocument()
  const button = screen.getByRole('button', { name: 'Try again' })
  await act(async () => fireEvent.click(button))
  expect(reprocessAsset).toHaveBeenCalledWith('a')
  expect(await screen.findByRole('alert')).toHaveTextContent('Nobody is there')
})

it('also helps when the server gave up without a reason', () => {
  show([], 'ERROR')
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
})

it('offers nothing for a photo that only lacks a part, and is silent for a good one', () => {
  const { unmount } = show(['INCOMPLETE_FILE'])
  expect(screen.getByText(/ends too early/)).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
  unmount()
  expect(show(['EXIF_UNAVAILABLE']).container).toBeEmptyDOMElement()
})
