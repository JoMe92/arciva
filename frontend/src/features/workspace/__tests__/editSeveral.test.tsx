import { act, configure, fireEvent, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MAX_CACHED_EDITS, ProjectEdits } from '../edits/projectEdits'
import { usePageContext } from '../../agent/agentStore'
import * as drafts from '../../creations/ProjectDrafts'
import * as creation from '../../creations/NewCreationDialog'
import * as picture from '../../phone/MissingPicture'
import * as place from '../useOpenPhotoPlace'
import * as live from '../components/LiveViews'
import { useShortcuts } from '../../../shared/hooks/useShortcuts'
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

it('checks for overlays once per photo step and honours a menu opened between steps', async () => {
  await openSmallProject([file('a'), file('b'), file('c')])
  const { result } = renderHook(() => usePageContext())
  renderHook(() => useShortcuts({ '?': vi.fn() }))
  await key('d')
  const query = vi.spyOn(document, 'querySelector')
  await key('ArrowRight')
  expect(result.current.photo_id).toBe('b')
  expect(query.mock.calls.filter(([selector]) => selector.includes('role="dialog"'))).toHaveLength(
    1
  )

  const menu = document.createElement('div')
  menu.setAttribute('role', 'menu')
  document.body.append(menu)
  try {
    await key('ArrowRight')
    expect(result.current.photo_id).toBe('b')
  } finally {
    menu.remove()
  }
  await key('ArrowRight')
  expect(result.current.photo_id).toBe('c')
})

it('leaves project drafts in place when browsing and starts one with the latest selection', async () => {
  const panel = vi.spyOn(drafts, 'default')
  const dialog = vi.spyOn(creation, 'default')
  await openSmallProject(
    ['a', 'b', 'c', 'd'].map((name) => file(name)),
    {
      answer: (path) => (path.endsWith('/creations') ? [] : undefined),
    }
  )
  await screen.findByText(/of this project appear here/)
  await key('d')
  panel.mockClear()
  await key('ArrowRight')
  expect(panel).not.toHaveBeenCalled()

  await key('g')
  await key('Home')
  await key('ArrowRight', { shiftKey: true })
  expect(screen.getByText('Starts with the 2 photos you selected.')).toBeInTheDocument()
  await key('End')
  await key('ArrowLeft', { shiftKey: true })
  fireEvent.click(screen.getByRole('button', { name: 'New…' }))
  expect(dialog.mock.lastCall?.[0].photos.map(({ id }) => id)).toEqual(['c', 'd'])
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

it('changes the open photo and its single selection together in the paginator', async () => {
  await openSmallProject([file('a'), file('b')])
  const detail = vi.spyOn(live, 'LiveDetailView')
  await key('d')
  const next = screen.getByRole('button', { name: 'Next photo' })
  detail.mockClear()
  await act(async () => void fireEvent.click(next))
  expect(detail.mock.lastCall?.[0].currentPhoto?.id).toBe('b')
  for (const [view] of detail.mock.calls) {
    expect(view.selectedIds).toEqual(new Set([view.items[view.index].id]))
  }
})

it('steps through a selection without copying the list for a reduced preview', async () => {
  const best = vi.spyOn(picture, 'useBestPicture').mockImplementation(({ thumb }) => thumb)
  const detail = vi.spyOn(live, 'LiveDetailView')
  const hasEdits = vi.spyOn(ProjectEdits.prototype, 'hasEdits')
  const photos = Array.from({ length: 16 }, (_, i) => ({
    ...file('shot-' + i),
    thumb_url: '/small/' + i,
    preview_url: '/large/' + i,
    on_phone: i === 3,
  }))
  await openSmallProject(photos)
  const { result } = renderHook(() => usePageContext())
  await key('g')
  await key('a', { ctrlKey: true })
  await key('d')
  const selection = result.current.selected
  expect(selection).toEqual(photos.filter((photo) => !photo.on_phone).map((photo) => photo.id))
  const shown = () => detail.mock.lastCall![0]
  const { items } = shown()
  expect(shown().currentPhoto).toMatchObject({
    id: 'shot-0',
    reduced: true,
    previewSrc: items[0].thumbSrc,
  })
  const scan = vi.spyOn(shown().selectedIds!, 'forEach')
  hasEdits.mockClear()
  await key('ArrowRight')
  expect(scan).not.toHaveBeenCalled()
  expect(shown().items).toBe(items)
  expect(items[0].previewSrc).toMatch(/\/large\/0$/)
  expect(shown().currentPhoto).toMatchObject({
    id: 'shot-1',
    reduced: true,
    previewSrc: items[1].thumbSrc,
  })
  expect(result.current.photo_id).toBe('shot-1')
  expect(result.current.selected).toBe(selection)
  expect(hasEdits.mock.calls.length).toBeLessThan(photos.length)
  best.mockImplementation(({ preview }) => preview)
  await key('ArrowRight')
  expect(shown().currentPhoto).toBe(items[2])
  await key('ArrowRight')
  expect(result.current.photo_id).toBeUndefined()
  expect(result.current.selected).toBe(selection)
  await key('g')
  await key('Home')
  expect(result.current.selected).toEqual(['shot-0'])
})

it('keeps positions across ratings and moves the next photo up after rejection', async () => {
  const locate = vi.spyOn(place, 'useOpenPhotoPlace')
  const photos = [file('a'), file('b'), file('c')]
  await openOutbox('user')
  try {
    await openSmallProject(photos, {
      answer: (path, init) => {
        if (!path.endsWith('/interactions:apply')) return
        const { asset_ids, ...marks } = JSON.parse(String(init?.body))
        return {
          items: photos.filter((p) => asset_ids.includes(p.id)).map((p) => ({ ...p, ...marks })),
        }
      },
    })
    await key('d')
    const shown = () => locate.mock.lastCall!
    const positions = shown()[1]
    await key('4')
    expect(shown()[0][0]).toMatchObject({ id: 'a', rating: 4 })
    expect(shown()[1]).toBe(positions)
    await key('x')
    expect(shown()[1]).toEqual(
      new Map([
        ['b', 0],
        ['c', 1],
      ])
    )
    expect(shown()[0][shown()[2]].id).toBe('b')
    expect(positions.get('b')).toBe(1)
  } finally {
    await act(() => openOutbox(null))
  }
})

it('checks the film of other photos only when the development tool needs them', async () => {
  const film = vi.spyOn(ProjectEdits.prototype, 'filmKind')
  await openSmallProject(
    [file('scan'), file('second'), file('clip'), file('local')].map((p) => ({
      ...p,
      original_filename: p.id === 'clip' ? 'clip.mp4' : p.original_filename,
      on_phone: p.id === 'local',
    }))
  )
  await key('d')
  expect(film).not.toHaveBeenCalled()
  await key('n')
  expect(
    await screen.findByRole('button', { name: 'Develop all 2 photos shown' })
  ).toBeInTheDocument()
})

it('counts film kinds only when the roll is shown and reuses them between scans', async () => {
  const film = vi.spyOn(ProjectEdits.prototype, 'filmKind')
  const scans = ['bw', 'color', 'bw', 'color', 'color'].map((kind, i) =>
    file('scan-' + i, { film: { kind, black: [0, 0, 0], white: [1, 1, 1] } })
  )
  await openSmallProject([...scans, file('digital')])
  await key('d')
  film.mockClear()
  await key('ArrowRight')
  expect(film).not.toHaveBeenCalled()
  await key('n')
  expect(await screen.findByText('Use for the whole roll (2 others)')).toBeInTheDocument()
  film.mockClear()
  await key('ArrowRight')
  expect(await screen.findByText('Use for the whole roll (1 other)')).toBeInTheDocument()
  expect(film.mock.calls.length).toBeLessThan(scans.length)
})
