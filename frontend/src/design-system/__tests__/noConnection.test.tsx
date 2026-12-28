import type { ReactElement } from 'react'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import Library from '../../pages/Library'
import People from '../../pages/People'
import ProjectIndex from '../../pages/ProjectIndex'
import Similar from '../../pages/Similar'
import Trash from '../../pages/Trash'
import { fetchTrash } from '../../shared/api/trash'
import { ThemeProvider } from '../../shared/theme'

vi.mock('../../shared/api/trash', () => ({
  fetchTrash: vi.fn(),
  moveToTrash: vi.fn(),
  removeFromProject: vi.fn(),
  restoreFromTrash: vi.fn(),
  deleteForGood: vi.fn(),
}))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

function show(page: ReactElement) {
  render(
    <ThemeProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>{page}</MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

describe('a page without a connection (FB-18)', () => {
  beforeEach(() => {
    // Whatever asks all the same gets no answer.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {}))
    )
    vi.mocked(fetchTrash).mockResolvedValue({
      assets: [{ asset_id: 'one', original_filename: 'one.jpg', type: 'JPEG' }],
      total: 1,
      next_cursor: null,
      retention_days: 30,
    })
  })
  afterEach(() => {
    act(() => onlineManager.setOnline(true))
    vi.unstubAllGlobals()
  })

  it.each([
    ['Library', Library, /No photos yet/],
    ['Trash', Trash, /The trash is empty/],
    ['Similar', Similar, /No similar photos/],
    ['People', People, /Nobody|Nothing (here|found)/],
    ['ProjectIndex', ProjectIndex, /No projects/],
  ])('says so and is not empty: %s', async (_, Page, empty) => {
    onlineManager.setOnline(false)
    show(<Page />)
    expect(await screen.findByText('No connection', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText(/^Nothing is lost\. This loads by itself/)).toBeInTheDocument()
    expect(screen.queryByText(empty)).not.toBeInTheDocument()
    expect(screen.queryByText(/^0 /)).not.toBeInTheDocument()
  })

  it('goes on by itself, and keeps what is loaded', async () => {
    onlineManager.setOnline(false)
    show(<Trash />)
    await screen.findByText('No connection', {}, { timeout: 3000 })
    act(() => onlineManager.setOnline(true))
    expect(await screen.findByRole('button', { name: 'Select one.jpg' })).toBeInTheDocument()
    expect(screen.queryByText('No connection')).not.toBeInTheDocument()

    act(() => onlineManager.setOnline(false))
    expect(screen.getByRole('button', { name: 'Select one.jpg' })).toBeInTheDocument()
    expect(screen.queryByText('No connection')).not.toBeInTheDocument()
  })
})
