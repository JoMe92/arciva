import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { fetchImageHubAssets } from '../../../shared/api/hub'
import { ThemeProvider } from '../../../shared/theme'
import { PhotoPicker } from '../PhotoPicker'

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))
vi.mock('../../../shared/api/hub', () => ({
  FIRST_LIBRARY_PHOTOS: 100,
  libraryStartPath: () => '/v1/image-hub/assets',
  fetchImageHubProjects: vi.fn(),
  fetchImageHubAssets: vi.fn(async () => ({
    assets: ['a', 'b'].map((id) => ({
      asset_id: id,
      original_filename: `${id}.raf`,
      type: 'RAW',
      taken_at: null,
      projects: [],
    })),
    total: 2,
    next_cursor: null,
  })),
  fetchImageHubFacets: vi.fn(),
}))

it('starts with RAW photos if one is needed, and chooses a single one', async () => {
  const onChoose = vi.fn()
  render(
    <ThemeProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PhotoPicker title="Camera" subtitle="" raw onChoose={onChoose} onClose={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
  const tile = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}.raf`) })
  fireEvent.click(await tile('a'))
  expect(JSON.stringify(vi.mocked(fetchImageHubAssets).mock.calls[0])).toContain('RAW')
  expect(screen.queryByRole('button', { name: 'Select all' })).not.toBeInTheDocument()
  fireEvent.click(await tile('b'))
  await waitFor(async () => expect(await tile('a')).toHaveAttribute('aria-pressed', 'false'))
  fireEvent.click(screen.getByRole('button', { name: 'Read the chart' }))
  expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ asset_id: 'b' }))
})
