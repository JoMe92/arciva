import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import CreationEditor from '../CreationEditor'
import * as api from '../../shared/api/creations'
import { triggerBrowserDownload } from '../../shared/downloads'

vi.mock('../../shared/api/creations', async (original) => ({
  ...(await original<typeof api>()),
  fetchCreation: vi.fn(),
  saveCreation: vi.fn(),
  createCreation: vi.fn(),
  exportCreation: vi.fn(),
}))
vi.mock('../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))
vi.mock('../../features/agent/Agent', () => ({ AgentButton: () => null }))
vi.mock('../../features/creations/usePictures', () => ({ usePictures: () => ({}) }))

const photo = (asset_id: string, x: number): api.CreationPhoto => ({
  type: 'photo',
  asset_id,
  x,
  y: 0,
  width: 200,
  height: 200,
  fill: true,
  focus_x: 0.5,
  focus_y: 0.5,
  zoom: 1,
})

const draft = (patch: Partial<api.Creation> = {}): api.Creation => ({
  id: 'one',
  kind: 'post',
  title: 'Summer',
  project_id: null,
  project_title: null,
  revision: 1,
  created_at: '2026-12-24T12:00:00Z',
  updated_at: '2026-12-24T12:00:00Z',
  document: {
    version: 1,
    size: { width: 1000, height: 1000, unit: 'px' },
    pages: [{ background: '#ffffff', items: [photo('a', 0), photo('b', 500)] }],
  },
  photos: ['a', 'b'].map((id) => ({
    id,
    name: `${id}.jpg`,
    raw: false,
    width: 300,
    height: 200,
    thumb_url: null,
    medium_url: null,
    grid_url: null,
    preview_url: null,
    edits: null,
  })),
  missing: [],
  ...patch,
})

function open(creation = draft()) {
  vi.mocked(api.fetchCreation).mockResolvedValue(creation)
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/creations/one']}>
        <Routes>
          <Route path="/creations/:id" element={<CreationEditor />} />
          <Route path="/creations" element={<p>All drafts</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

const savedItems = () =>
  vi
    .mocked(api.saveCreation)
    .mock.calls.at(-1)![1]
    .document.pages.map(({ items }) => items)
/** Saving waits a second for more changes. */
const saved = (times = 1) =>
  waitFor(() => expect(api.saveCreation).toHaveBeenCalledTimes(times), { timeout: 3000 })

describe('CreationEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.saveCreation).mockImplementation(async (_, change) =>
      draft({ ...change, revision: change.revision + 1 })
    )
  })
  afterEach(() => vi.restoreAllMocks())

  it('leads back to the project it was started in, and still to all drafts', async () => {
    open(draft({ project_id: 'p1', project_title: 'Alps' }))
    expect(await screen.findByRole('link', { name: 'Back to “Alps”' })).toHaveAttribute(
      'href',
      '/projects/p1'
    )
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'All collages, books and films' }))
    expect(await screen.findByText('All drafts')).toBeInTheDocument()
  })

  it('leads back to all drafts without a project', async () => {
    // The project of the draft was deleted.
    open(draft({ project_id: 'p1', project_title: null }))
    expect(await screen.findByRole('link', { name: 'To all drafts' })).toHaveAttribute(
      'href',
      '/creations'
    )
  })

  it('drags a photo as one step, and saves it', async () => {
    open()
    const item = await screen.findByRole('button', { name: 'Photo: a.jpg' })
    vi.spyOn(item.parentElement!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 500,
      height: 500,
    } as DOMRect)
    fireEvent.pointerDown(item, { button: 0, pointerId: 1, clientX: 50, clientY: 50 })
    fireEvent.pointerMove(item, { pointerId: 1, clientX: 60, clientY: 90, altKey: true })
    fireEvent.pointerMove(item, { pointerId: 1, clientX: 70, clientY: 150, altKey: true })
    fireEvent.pointerUp(item, { pointerId: 1, clientX: 70, clientY: 150 })
    expect(screen.getByLabelText('From left (px)')).toHaveValue(40)
    expect(screen.getByLabelText('From top (px)')).toHaveValue(200)
    await saved()
    expect(savedItems()[0][0]).toMatchObject({ x: 40, y: 200 })

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByLabelText('From left (px)')).toHaveValue(0)
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
    await saved(2)
    expect(vi.mocked(api.saveCreation).mock.calls[1][1].revision).toBe(2)
  })

  it('moves and removes with the keyboard', async () => {
    open()
    const item = await screen.findByRole('button', { name: 'Photo: b.jpg' })
    fireEvent.keyDown(item, { key: 'ArrowRight' })
    fireEvent.keyDown(item, { key: 'ArrowDown', shiftKey: true })
    fireEvent.keyDown(screen.getByRole('button', { name: 'Photo: a.jpg' }), { key: 'Delete' })
    expect(screen.queryByRole('button', { name: 'Photo: a.jpg' })).toBeNull()
    await saved()
    expect(savedItems()[0]).toMatchObject([{ asset_id: 'b', x: 501, y: 10 }])
  })

  it('takes exact numbers, and says which are possible', async () => {
    open()
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Photo: a.jpg' }), {
      button: 0,
      pointerId: 1,
    })
    const width = screen.getByLabelText('Width (px)')
    fireEvent.change(width, { target: { value: '0' } })
    expect(width).toHaveAttribute('aria-invalid', 'true')
    fireEvent.change(width, { target: { value: '321' } })
    expect(width).toHaveAttribute('aria-invalid', 'false')
    await saved()
    expect(savedItems()[0][0]).toMatchObject({ width: 321 })
  })

  it('writes text with a height for all lines', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Add text' }))
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'One\nTwo' } })
    fireEvent.change(screen.getByLabelText('Size of the letters (px)'), {
      target: { value: '40' },
    })
    await saved()
    expect(savedItems()[0][2]).toMatchObject({ text: 'One\nTwo', size: 40, height: 100 })
  })

  it('changes white space, and adds a page', async () => {
    open()
    // A third of the way, as it ends at 30 %.
    fireEvent.change(await screen.findByRole('slider', { name: /White space around/ }), {
      target: { value: String(100 / 3) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'New page' }))
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
    await saved()
    expect(savedItems()[0][0]).toMatchObject({ x: 100 })
    expect(savedItems()[1]).toEqual([])
  })

  it('keeps both versions if another device changed the draft', async () => {
    vi.mocked(api.saveCreation).mockRejectedValue(
      Object.assign(new Error('Changed'), { status: 409 })
    )
    open()
    vi.mocked(api.createCreation).mockResolvedValue(draft({ id: 'two' }))
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Mine' } })
    vi.mocked(api.fetchCreation).mockResolvedValue(draft({ title: 'Theirs', revision: 2 }))
    const message = await screen.findByRole('alert', {}, { timeout: 3000 })
    expect(message).toHaveTextContent('another device')
    fireEvent.click(within(message).getByRole('button', { name: 'Save mine as a copy' }))
    await waitFor(() => expect(api.createCreation).toHaveBeenCalled())
    expect(vi.mocked(api.createCreation).mock.calls[0][0].title).toBe('Mine (copy)')
  })

  it('goes on if only the answer of the last save got lost', async () => {
    open()
    vi.mocked(api.saveCreation).mockRejectedValueOnce(
      Object.assign(new Error('Changed'), { status: 409 })
    )
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Mine' } })
    vi.mocked(api.fetchCreation).mockResolvedValue(draft({ title: 'Mine', revision: 2 }))
    await saved()
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('saves what is left when the page is closed', async () => {
    open()
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'New' } })
    fireEvent.click(screen.getByRole('link', { name: 'To all drafts' }))
    expect(api.saveCreation).toHaveBeenCalledWith('one', expect.objectContaining({ title: 'New' }))
    await act(async () => undefined)
  })

  it('exports the last changes', async () => {
    vi.mocked(api.exportCreation).mockResolvedValue({ url: '/file', filename: 'Summer.png' })
    open()
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'New' } })
    fireEvent.click(screen.getByRole('button', { name: 'Export' }))
    const dialog = screen.getByRole('dialog', { name: 'Export' })
    fireEvent.click(within(dialog).getByLabelText('PNG'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(triggerBrowserDownload).toHaveBeenCalledWith('/file', 'Summer.png'))
    expect(vi.mocked(api.saveCreation).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(api.exportCreation).mock.invocationCallOrder[0]
    )
    expect(vi.mocked(api.exportCreation).mock.calls[0][1]).toEqual({ format: 'PNG' })
  })
})
