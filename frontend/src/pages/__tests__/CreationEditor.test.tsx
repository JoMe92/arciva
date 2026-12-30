import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createBrowserRouter,
  createMemoryRouter,
  RouterProvider,
  Route,
  Routes,
} from 'react-router-dom'
import CreationEditor from '../CreationEditor'
import { AI_KEY } from '../../features/ai/useAi'
import ImportStatus from '../../features/hub/components/ImportStatus'
import * as api from '../../shared/api/creations'
import * as processing from '../../shared/api/processing'
import { triggerBrowserDownload } from '../../shared/downloads'
import { HELP_URL } from '../../shared/help'
import * as library from '../../shared/library'

const logout = vi.fn<() => Promise<void>>()
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'jo@example.com' }, logout }),
}))
vi.mock('../../components/modals/SettingsDialog', () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="Settings">
      <button onClick={onClose}>Done</button>
    </div>
  ),
}))
vi.mock('../../shared/api/creations', async (original) => ({
  ...(await original<typeof api>()),
  fetchCreation: vi.fn(),
  saveCreation: vi.fn(),
  createCreation: vi.fn(),
  exportCreation: vi.fn(),
}))
vi.mock('../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))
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

function open(creation = draft(), { importing = false } = {}) {
  vi.mocked(api.fetchCreation).mockResolvedValue(creation)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(AI_KEY, { enabled: true })
  if (importing) {
    vi.spyOn(processing, 'fetchProcessingState').mockResolvedValue({
      running: true,
      waiting: 12,
      originals: 'connected',
    })
  }
  const router = createMemoryRouter(
    [
      { path: '/creations/:id', element: <>{importing ? <ImportStatus /> : null}<CreationEditor /></> },
      { path: '/creations', element: <p>All drafts</p> },
      { path: '/library', element: <p>Library</p> },
    ],
    { initialEntries: ['/library', '/creations/one'] }
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return router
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
    logout.mockResolvedValue(undefined)
    vi.mocked(api.saveCreation).mockImplementation(async (_, change) =>
      draft({ ...change, revision: change.revision + 1 })
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    onlineManager.setOnline(true)
  })

  it('marks changes immediately on a phone, including undo and redo before autosave', async () => {
    vi.stubGlobal('innerWidth', 360)
    open()
    const title = await screen.findByLabelText('Title')
    const status = screen.getByRole('status')
    vi.useFakeTimers()
    fireEvent.change(title, { target: { value: 'July' } })
    expect(status).toHaveTextContent('Not saved')
    expect(status).not.toHaveClass('hidden')
    expect(api.saveCreation).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(status).toHaveTextContent('Saved')
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
    expect(status).toHaveTextContent('Not saved')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(status).toHaveTextContent('Saved')
    expect(api.saveCreation).toHaveBeenCalledTimes(1)
  })

  it('keeps the editor after a failed save on leaving and retries before following the link', async () => {
    vi.mocked(api.saveCreation).mockRejectedValueOnce(new Error('No connection'))
    open()
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'July' } })
    await act(async () => void fireEvent.click(screen.getByRole('link', { name: 'To all drafts' })))
    expect(screen.queryByLabelText('Title')).toHaveValue('July')
    const question = screen.getByRole('dialog')
    expect(question).toHaveTextContent('No connection')
    fireEvent.click(within(question).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('All drafts')).toBeVisible()
    expect(api.saveCreation).toHaveBeenCalledTimes(2)
    expect(api.saveCreation).toHaveBeenLastCalledWith(
      'one',
      expect.objectContaining({ title: 'July' })
    )
  })

  it('protects changes on history Back while offline until explicitly discarded', async () => {
    const router = open()
    const title = await screen.findByLabelText('Title')
    act(() => onlineManager.setOnline(false))
    fireEvent.change(title, { target: { value: 'July' } })
    expect(screen.getByRole('alert')).toHaveTextContent('No connection')
    await act(() => router.navigate(-1))
    expect(screen.queryByLabelText('Title')).toHaveValue('July')
    const question = screen.getByRole('dialog')
    expect(question).toHaveTextContent('No connection')
    fireEvent.keyDown(question, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(title).toHaveValue('July')
    await act(() => router.navigate(-1))
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(await screen.findByText('Library')).toBeVisible()
    expect(api.saveCreation).not.toHaveBeenCalled()
  })

  it('keeps the edit across browser Back, Cancel and a background refresh on reconnect', async () => {
    vi.mocked(api.fetchCreation).mockResolvedValue(draft())
    const client = new QueryClient()
    // The app renders its pages inside the same browser route.
    const router = createBrowserRouter([
      {
        path: '*',
        element: (
          <Routes>
            <Route path="/creations/:id" element={<CreationEditor />} />
            <Route path="/" element={<p>Projects</p>} />
          </Routes>
        ),
      },
    ])
    try {
      await router.navigate('/creations/one')
      render(
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      )
      const title = await screen.findByLabelText('Title')
      act(() => onlineManager.setOnline(false))
      fireEvent.change(title, { target: { value: 'July' } })
      window.history.back()
      const question = await screen.findByRole('dialog', { name: 'Unsaved changes' })
      await waitFor(() => expect(window.location.pathname).toBe('/creations/one'))
      fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }))
      await act(async () => {
        window.dispatchEvent(new Event('online'))
        await client.invalidateQueries()
      })
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
      expect(screen.getByLabelText('Title')).toHaveValue('July')
      expect(api.fetchCreation).toHaveBeenCalledTimes(1)
      expect(api.saveCreation).toHaveBeenCalledTimes(1)
    } finally {
      router.dispose()
      window.history.replaceState(null, '', '/')
    }
  })

  it('waits for the newest edit on Back and warns about closing the tab only while unsaved', async () => {
    let finish!: (answer: api.Creation) => void
    vi.mocked(api.saveCreation).mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve))
    )
    const router = open()
    const title = await screen.findByLabelText('Title')
    const mayClose = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(mayClose()).toBe(true)
    vi.useFakeTimers()
    fireEvent.change(title, { target: { value: 'July' } })
    expect(mayClose()).toBe(false)
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.getByRole('status')).toHaveTextContent('Saving…')
    fireEvent.change(title, { target: { value: 'August' } })
    await act(() => router.navigate(-1))
    expect(title).toHaveValue('August')
    expect(mayClose()).toBe(false)
    await act(async () => finish(draft({ title: 'July', revision: 2 })))
    expect(api.saveCreation).toHaveBeenLastCalledWith(
      'one',
      expect.objectContaining({ title: 'August', revision: 2 })
    )
    expect(screen.getByText('Library')).toBeVisible()
    expect(mayClose()).toBe(true)
  })

  it('asks after an earlier failure and keeps the editor on Cancel, including after retry', async () => {
    vi.mocked(api.saveCreation).mockRejectedValueOnce(new Error('Server unavailable'))
    const router = open()
    const title = await screen.findByLabelText('Title')
    vi.useFakeTimers()
    fireEvent.change(title, { target: { value: 'July' } })
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.getByRole('alert')).toHaveTextContent('Server unavailable')
    await act(() => router.navigate(-1))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(title).toHaveValue('July')
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.saveCreation).toHaveBeenCalledTimes(2)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
  })

  it.each([390, 1440])('keeps the draft open for settings and help at %i px', async (width) => {
    vi.stubGlobal('innerWidth', width)
    const help = vi.spyOn(window, 'open').mockReturnValue(null)
    open()
    const menu = await screen.findByRole('button', { name: 'More actions' })
    fireEvent.click(screen.getByRole('button', { name: 'Add text' }))
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'July' } })
    fireEvent.click(menu)
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toHaveAccessibleDescription(
      'jo@example.com'
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
    const settings = await screen.findByRole('dialog', { name: 'Settings' })
    expect(savedItems()[0][2]).toMatchObject({ text: 'July' })
    fireEvent.click(within(settings).getByRole('button', { name: 'Done' }))
    fireEvent.click(menu)
    fireEvent.click(screen.getByRole('menuitem', { name: 'User guide' }))
    expect(help).toHaveBeenCalledWith(HELP_URL, '_blank', 'noopener,noreferrer')
    expect(screen.getByLabelText('Text')).toHaveValue('July')
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled()
    expect(logout).not.toHaveBeenCalled()
  })

  it('only logs out once the latest change has reached the server', async () => {
    let finish!: (answer: api.Creation) => void
    vi.mocked(api.saveCreation).mockReturnValueOnce(
      new Promise((done) => {
        finish = done
      })
    )
    open()
    const title = await screen.findByLabelText('Title')
    fireEvent.change(title, { target: { value: 'July' } })
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(api.saveCreation).toHaveBeenCalledWith('one', expect.objectContaining({ title: 'July' }))
    expect(logout).not.toHaveBeenCalled()
    fireEvent.change(title, { target: { value: 'July and August' } })
    await act(async () => finish(draft({ title: 'July', revision: 2 })))
    expect(api.saveCreation).toHaveBeenLastCalledWith(
      'one',
      expect.objectContaining({ title: 'July and August', revision: 2 })
    )
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it.each(['Settings', 'Log out'])('keeps changes if saving before %s fails', async (name) => {
    vi.mocked(api.saveCreation).mockRejectedValue(new Error('Offline'))
    open()
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'July' } })
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline')
    expect(screen.getByLabelText('Title')).toHaveValue('July')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(logout).not.toHaveBeenCalled()
  })

  it('reports a failed logout and keeps the editor usable', async () => {
    logout.mockRejectedValueOnce(new Error('Offline'))
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not log out. Offline')
    expect(screen.getByRole('button', { name: 'More actions' })).toBeEnabled()
    expect(screen.getByLabelText('Title')).toHaveValue('Summer')
  })

  it('omits logout without a server', async () => {
    vi.spyOn(library, 'canDo').mockReturnValue(false)
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'More actions' }))
    expect(screen.queryByRole('menuitem', { name: 'Log out' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'User guide' })).toBeInTheDocument()
  })

  it('places Export between import progress and the assistant on a desktop', async () => {
    vi.stubGlobal('innerWidth', 1024)
    open(draft(), { importing: true })
    const header = within(await screen.findByRole('banner'))
    const progress = await header.findByRole('button', { name: 'Preparing photos, 12 left' })
    const exportButton = header.getByRole('button', { name: 'Export' })
    const assistant = header.getByRole('button', { name: 'Assistant' })
    expect(progress).toAppearBefore(exportButton)
    expect(exportButton).toAppearBefore(assistant)
    expect(assistant).toAppearBefore(header.getByRole('button', { name: 'More actions' }))
  })

  it.each([
    [360, 800],
    [844, 390],
  ])('opens import details and exports from the menu at %s × %s', async (width, height) => {
    vi.stubGlobal('innerWidth', width)
    vi.stubGlobal('innerHeight', height)
    open(draft(), { importing: true })
    const header = within(await screen.findByRole('banner'))
    const progress = await header.findByRole('button', { name: 'Preparing photos, 12 left' })
    const assistant = header.getByRole('button', { name: 'Assistant' })
    const menu = header.getByRole('button', { name: 'More actions' })
    expect(header.getByRole('textbox', { name: 'Title' })).toAppearBefore(progress)
    expect(progress).toAppearBefore(assistant)
    expect(assistant).toAppearBefore(menu)
    fireEvent.click(progress)
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Import' }), { key: 'Escape' })
    expect(progress).toHaveFocus()
    expect(header.queryByRole('button', { name: 'Export' })).toBeNull()
    fireEvent.click(menu)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export…' }))
    expect(screen.getByRole('dialog', { name: 'Export' })).toBeInTheDocument()
  })

  it.each([
    [360, 640],
    [844, 390],
  ])('keeps the page count, history and export together at %i × %i', async (width, height) => {
    vi.stubGlobal('innerWidth', width)
    vi.stubGlobal('innerHeight', height)
    const creation = draft()
    creation.document.pages.push({ background: '#ffffff', items: [photo('b', 0)] })
    open(creation)
    const preview = within(await screen.findByRole('group', { name: 'Page' }))
    const undo = preview.getByRole('button', { name: 'Undo' })
    const redo = preview.getByRole('button', { name: 'Redo' })
    const next = preview.getByRole('button', { name: 'Next page' })
    const previous = preview.getByRole('button', { name: 'Previous page' })
    expect(undo).toBeDisabled()
    expect(redo).toBeDisabled()
    expect(previous).toBeDisabled()
    expect(redo).toAppearBefore(previous)
    expect(screen.queryByRole('combobox', { name: 'Edit on this page' })).toBeNull()
    fireEvent.click(next)
    expect(next).toBeDisabled()
    expect(preview.queryByRole('button', { name: 'Photo: a.jpg' })).toBeNull()
    const count = preview.getByRole('button', { name: 'All pages, 2 of 2' })
    count.focus()
    fireEvent.click(count)
    const pages = within(screen.getByRole('dialog', { name: 'All pages' }))
    expect(pages.getByRole('button', { name: 'Open Page 2' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(pages.getByRole('button', { name: 'Open Page 1' }))
    expect(preview.getByRole('button', { name: 'All pages, 1 of 2' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    const first = screen.getAllByRole('menuitem')[0]
    expect(first).toHaveAccessibleName('Export…')
    fireEvent.click(first)
    const dialog = within(screen.getByRole('dialog', { name: 'Export' }))
    expect(dialog.getByRole('radio', { name: 'JPEG' })).toBeChecked()
    fireEvent.click(dialog.getByRole('radio', { name: 'PDF' }))
    expect(dialog.getByRole('radio', { name: 'PDF' })).toBeChecked()
    expect(dialog.getByRole('button', { name: 'Export' })).toBeEnabled()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(preview.getByRole('button', { name: 'Photo: a.jpg' })).toBeInTheDocument()
    expect(api.saveCreation).not.toHaveBeenCalled()
  })

  it('selects a covered photo by name and returns to the preview and page settings', async () => {
    vi.stubGlobal('innerWidth', 360)
    const creation = draft()
    creation.document.pages[0].items = [photo('a', 0), photo('b', 0)]
    open(creation)
    const picker = await screen.findByRole('combobox', { name: 'Edit on this page' })
    const preview = screen.getByRole('group', { name: 'Page' })
    const first = within(preview).getByRole('button', { name: 'Photo: a.jpg' })
    const panel = screen.getByRole('complementary', { name: 'Settings' })
    expect(within(panel).getByRole('heading', { name: 'Settings', level: 2 })).toBeVisible()
    panel.scrollTop = 500
    fireEvent.change(picker, { target: { value: '0' } })
    expect(first).toHaveAttribute('aria-pressed', 'true')
    expect(panel.scrollTop).toBe(0)
    expect(within(panel).getByRole('spinbutton', { name: 'Width (px)' })).toBeEnabled()
    fireEvent.click(within(panel).getByRole('button', { name: 'Done' }))
    expect(preview).toHaveFocus()
    expect(first).toHaveAttribute('aria-pressed', 'false')
    expect(within(panel).getByRole('button', { name: 'Add photos' })).toBeEnabled()
    fireEvent.click(first)
    expect(picker).toHaveValue('0')
    fireEvent.change(picker, { target: { value: '' } })
    expect(preview).toHaveFocus()
    expect(first).toHaveAttribute('aria-pressed', 'false')
    expect(api.saveCreation).not.toHaveBeenCalled()
  })

  it('leaves Export out of the phone menu for an empty draft', async () => {
    vi.stubGlobal('innerWidth', 390)
    const { document } = draft()
    open(draft({ document: { ...document, pages: [{ background: '#ffffff', items: [] }] } }))
    fireEvent.click(await screen.findByRole('button', { name: 'More actions' }))
    const menu = within(screen.getByRole('menu'))
    expect(menu.queryByRole('menuitem', { name: /Export/ })).toBeNull()
  })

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
    const router = open()
    vi.mocked(api.createCreation).mockResolvedValue(draft({ id: 'two' }))
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Mine' } })
    vi.mocked(api.fetchCreation).mockResolvedValue(draft({ title: 'Theirs', revision: 2 }))
    const message = await screen.findByRole('alert', {}, { timeout: 3000 })
    expect(message).toHaveTextContent('another device')
    await act(() => router.navigate(-1))
    expect(screen.getByRole('dialog')).toHaveTextContent('another device')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save mine as a copy' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/creations/two'))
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
