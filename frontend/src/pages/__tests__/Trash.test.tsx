import React from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import Trash from '../Trash'
import { deleteForGood, fetchTrash, restoreFromTrash } from '../../shared/api/trash'
import { ThemeProvider } from '../../shared/theme'

vi.mock('../../shared/api/trash', () => ({
  fetchTrash: vi.fn(),
  moveToTrash: vi.fn(),
  restoreFromTrash: vi.fn(),
  deleteForGood: vi.fn(),
}))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const photo = (id: string) => ({
  asset_id: id,
  original_filename: `${id}.jpg`,
  type: 'JPEG' as const,
})

describe('Trash', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchTrash).mockResolvedValue({
      assets: [photo('one'), photo('two')],
      total: 2,
      next_cursor: null,
      retention_days: 30,
    })
    render(
      <ThemeProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={['/trash']}>
            <Trash />
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>
    )
  })

  it('restores the selected photos', async () => {
    expect(await screen.findByText(/2 photos\. Deleted for good after 30 days/)).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Select two.jpg' }))
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(restoreFromTrash).toHaveBeenCalledWith(['two']))
    expect(await screen.findByText('1 photo restored.')).toBeInTheDocument()
  })

  it('shows a photo before it is deleted for good, and then the next one', async () => {
    fireEvent.click(await screen.findByRole('button', { name: /^one.jpg/ }))
    const viewer = await screen.findByRole('dialog', { name: 'one.jpg' })
    // A photo in the trash cannot be exported or turned.
    expect(within(viewer).queryByRole('button', { name: 'Export' })).not.toBeInTheDocument()
    fireEvent.click(within(viewer).getByRole('button', { name: 'Delete for good' }))
    expect(deleteForGood).not.toHaveBeenCalled()
    const question = screen.getByRole('dialog', { name: 'Delete for good' })
    fireEvent.click(within(question).getByRole('button', { name: 'Delete for good' }))
    await waitFor(() => expect(deleteForGood).toHaveBeenCalledWith(['one']))
    expect(await screen.findByRole('dialog', { name: 'two.jpg' })).toBeInTheDocument()
  })

  it('cancels permanent deletion before leaving the selection with Escape', async () => {
    const first = await screen.findByRole('button', { name: /^one.jpg/ })
    act(() => first.focus())
    fireEvent.keyDown(first, { key: 'ArrowRight', shiftKey: true })
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    fireEvent.keyDown(document.body, { key: 'Delete' })
    const question = screen.getByRole('dialog', { name: 'Delete for good' })
    expect(question).toHaveTextContent('2 photos will be deleted from the disk')
    fireEvent.keyDown(question, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'false')
    expect(deleteForGood).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: /^one.jpg/ }))
    expect(await screen.findByRole('dialog', { name: 'one.jpg' })).toBeInTheDocument()
  })

  it('empties the trash only after a confirmation', async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Empty trash' }))
    const dialog = screen.getByRole('dialog', { name: 'Empty trash' })
    expect(deleteForGood).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete for good' }))
    await waitFor(() => expect(deleteForGood).toHaveBeenCalledWith('all'))
  })

  it('restores and deletes with a right-click', async () => {
    fireEvent.contextMenu(await screen.findByRole('button', { name: /^one.jpg/ }), { button: 2 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete for good…' }))
    expect(deleteForGood).not.toHaveBeenCalled()
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete for good' })
    )
    await waitFor(() => expect(deleteForGood).toHaveBeenCalledWith(['one']))
    fireEvent.contextMenu(await screen.findByRole('button', { name: /^two.jpg/ }), { button: 2 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore' }))
    await waitFor(() => expect(restoreFromTrash).toHaveBeenCalledWith(['two']))
  })
})
