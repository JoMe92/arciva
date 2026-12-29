import { act, configure, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MAX_CACHED_EDITS } from '../edits/projectEdits'
import { openOutbox, waitingEdits } from '../../../shared/saving/outbox'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

// The whole page takes its time on a busy computer.
configure({ asyncUtilTimeout: 10_000 })
vi.setConfig({ testTimeout: 60_000 })
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const key = (name: string, init = {}) =>
  act(async () => void fireEvent.keyDown(document.body, { key: name, ...init }))

it('resets only the open photo, or says how many', async () => {
  await openSmallProject(['a', 'b', 'c'].map((name) => file(name, { exposure: { exposure: 1 } })))
  await key('q')
  await key('g')
  await key('a', { ctrlKey: true })
  const all = await screen.findByRole('switch', { name: 'Edit all 3 selected photos' })
  expect(all).toBeChecked()
  fireEvent.click(all)
  expect(await screen.findByTitle('Reset removes all edits of this photo.')).toBeInTheDocument()

  fireEvent.click(all)
  fireEvent.click(await screen.findByRole('button', { name: 'Reset 3 photos' }))
  expect(await screen.findByText('Edits of 3 photos removed.')).toBeInTheDocument()
  expect(screen.getByTitle('These photos have no edits.')).toBeInTheDocument()

  const [undo] = screen.getAllByRole('button', { name: 'Undo' }).filter((b) => b.textContent)
  fireEvent.click(undo)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Reset 3 photos' })).toBeEnabled())
})

it('leaves a slider its own keys, and gives the photos all others', async () => {
  await openSmallProject([file('a'), file('b')])
  await key('q')
  const slider = await screen.findByRole('slider', { name: 'Exposure' })
  slider.focus()
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Norway')
  expect(screen.getAllByText(/1 of 2/).length).toBeGreaterThan(0)
  fireEvent.keyDown(slider, { key: '4' })
  expect(await screen.findByRole('button', { name: 'Rate 4 stars' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )

  // Nobody would see what is taken back behind a dialog.
  const dialog = document.createElement('div')
  dialog.setAttribute('role', 'dialog')
  document.body.append(dialog)
  await key('z', { ctrlKey: true })
  expect(screen.getByRole('button', { name: 'Rate 4 stars' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  dialog.remove()
  await key('z', { ctrlKey: true })
  expect(await screen.findByText(/^Undone/)).toBeInTheDocument()
})

it('keeps the end of the grid as the anchor while extending and shrinking a selection', async () => {
  await openSmallProject(['a', 'b', 'c', 'd'].map((name) => file(name)))
  await key('g')
  await key('End')
  await key('ArrowLeft', { shiftKey: true })
  await key('ArrowLeft', { shiftKey: true })
  expect(await screen.findByText('3 of 4 selected')).toBeInTheDocument()
  await key('ArrowRight', { shiftKey: true })
  expect(await screen.findByText('2 of 4 selected')).toBeInTheDocument()
  await key('p')
  expect(await screen.findByText(/2 of 4 selected · 2 picked/)).toBeInTheDocument()
})

it('keeps individual crops and layers across a whole selection, undo and redo', async () => {
  const count = MAX_CACHED_EDITS + 30
  const layers = [{ id: 'sky', name: 'Sky', adjustments: { exposure: { exposure: -1 } } }]
  const photos = Array.from({ length: count }, (_, i) =>
    file('photo-' + i, { crop: { rotation: (i % 5) + 1 }, layers })
  )
  await openOutbox('user')
  try {
    await openSmallProject(photos, {
      answer: (path) => {
        if (path.endsWith('/quick-fix:batch')) throw new TypeError('offline')
      },
    })
    await key('q')
    await key('g')
    await key('a', { ctrlKey: true })
    await screen.findByRole('switch', { name: 'Edit all ' + count + ' selected photos' })
    const slider = await screen.findByRole('slider', { name: 'Exposure' })
    fireEvent.pointerDown(slider)
    fireEvent.change(slider, { target: { value: '90' } })
    fireEvent.pointerUp(slider)
    const saved = (i: number) => waitingEdits('p', 'photo-' + i)
    for (const i of [0, 51, count - 1]) {
      expect(saved(i)).toMatchObject({ crop: { rotation: (i % 5) + 1 }, layers })
      expect(saved(i)?.exposure).toBeDefined()
    }
    const last = saved(count - 1)
    await key('z', { ctrlKey: true })
    expect(saved(count - 1)?.exposure).toBeUndefined()
    expect(saved(count - 1)).toMatchObject({ crop: { rotation: 1 }, layers })
    await key('z', { ctrlKey: true, shiftKey: true })
    expect(saved(count - 1)).toEqual(last)
  } finally {
    await act(() => openOutbox(null))
  }
})
