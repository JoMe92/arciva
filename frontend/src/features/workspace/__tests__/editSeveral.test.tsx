import {
  act,
  configure,
  fireEvent,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NEW_EDITS } from '../../../shared/api/newEdits'
import * as outbox from '../../../shared/saving/outbox'
import { MAX_CACHED_EDITS, ProjectEdits } from '../edits/projectEdits'
import { usePageContext } from '../../agent/agentStore'
import * as drafts from '../../creations/ProjectDrafts'
import * as creation from '../../creations/NewCreationDialog'
import * as picture from '../../phone/MissingPicture'
import * as place from '../useOpenPhotoPlace'
import * as live from '../components/LiveViews'
import { useShortcuts } from '../../../shared/hooks/useShortcuts'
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
// These projects reuse photo IDs. Waiting edits take precedence over a fresh server response.
beforeEach(() => outbox.openOutbox('user'))
afterEach(async () => {
  await outbox.openOutbox(null)
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// A refused save reloads the project and restores the server's earlier values.
function acceptChanges(path: string, init?: RequestInit) {
  if (path.endsWith('/features')) return { features: [NEW_EDITS] }
  if (path.endsWith('/interactions:apply')) {
    const { asset_ids, ...marks } = JSON.parse(String(init?.body))
    return { items: asset_ids.map((id: string) => ({ ...file(id), ...marks })) }
  }
  if (path.endsWith('/quick-fix:batch')) {
    const { items }: { items: { asset_id: string; adjustments: object }[] } = JSON.parse(
      String(init?.body)
    )
    return {
      items: items.map(({ asset_id, adjustments }) => file(asset_id, adjustments)),
      refused: [],
    }
  }
}
const saving = { answer: acceptChanges }

const key = (name: string, init = {}) =>
  act(async () => void fireEvent.keyDown(document.body, { key: name, ...init }))

const ids = ['a', 'b', 'c', 'd']
const editAll = () => screen.getByRole('switch', { name: 'Edit all 3 selected photos' })
const undoEdit = () => key('z', { ctrlKey: true })

async function openFourth() {
  const saves = vi.spyOn(outbox, 'queueEdits').mockImplementation(() => {})
  const turns: { asset_ids: string[]; quarters: number }[] = []
  const photos = ids.map((name, i) => ({
    ...file(name, { exposure: { exposure: 1 } }),
    taken_at: `2024-05-01T10:00:0${4 - i}`,
  }))
  await openSmallProject(photos, {
    answer(path, init) {
      if (path.endsWith('/features')) return { features: [NEW_EDITS] }
      if (path.endsWith('/looks'))
        return [{ id: 'sun', name: 'Evening', adjustments: { color: { temperature: 0.4 } } }]
      if (path.endsWith('/assets:turn')) {
        const request: (typeof turns)[number] = JSON.parse(String(init?.body))
        turns.push(request)
        return { items: photos.filter((photo) => request.asset_ids.includes(photo.id)) }
      }
    },
  })
  await key('q')
  await key('g')
  await key('Home')
  await key('ArrowRight', { shiftKey: true })
  await key('ArrowRight', { shiftKey: true })
  expect(screen.getByText('3 selected')).toBeInTheDocument()
  await key('d')
  await key('ArrowRight')
  expect(editAll()).toBeChecked()
  return { saved: () => saves.mock.lastCall![1], turns }
}

it('counts the open photo outside the selection once when editing together', async () => {
  const { saved } = await openFourth()
  const slider = screen.getByRole('slider', { name: 'Exposure' })
  fireEvent.pointerDown(slider)
  fireEvent.change(slider, { target: { value: '90' } })
  fireEvent.pointerUp(slider)
  const adjusted = saved()
  expect(Object.keys(adjusted).sort()).toEqual(ids)
  for (const id of ids) expect(adjusted[id]).toEqual(adjusted.d)
  expect(screen.queryByText('Changes apply to 4 photos.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Reset 4 photos' }))
  expect(saved()).toEqual({ a: {}, b: {}, c: {}, d: {} })
  expect(screen.getByText('Edits of 4 photos removed.')).toBeInTheDocument()

  await key('ArrowLeft')
  expect(screen.queryByText(/^Changes apply/)).toBeNull()
  expect(screen.getByRole('button', { name: 'Reset 3 photos' })).toBeDisabled()
  fireEvent.click(editAll())
  await undoEdit()
  expect(saved()).toEqual(adjusted)
  expect(screen.getByRole('slider', { name: 'Exposure' })).toHaveValue('90')
  await key('ArrowRight')
  expect(editAll()).not.toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Reset all' }))
  expect(saved()).toEqual({ d: {} })
})

it('applies a look and turns the same photos as the sliders', async () => {
  const { saved, turns } = await openFourth()
  fireEvent.click(screen.getByRole('tab', { name: 'Looks' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Evening' }))
  expect(Object.keys(saved()).sort()).toEqual(ids)
  for (const id of ids) expect(saved()[id]).toMatchObject({ look: { id: 'sun' } })
  await undoEdit()
  for (const id of ids) expect(saved()[id]).not.toHaveProperty('look')

  fireEvent.click(editAll())
  fireEvent.click(screen.getByRole('button', { name: 'Evening' }))
  expect(Object.keys(saved())).toEqual(['d'])
  await undoEdit()
  fireEvent.click(editAll())

  fireEvent.click(screen.getByRole('tab', { name: 'Crop' }))
  fireEvent.click(screen.getByRole('button', { name: 'Turn right' }))
  expect(await screen.findByText('4 photos turned.')).toBeInTheDocument()
  expect(turns[0]).toEqual({ asset_ids: ids, quarters: 1 })
  fireEvent.click(editAll())
  await undoEdit()
  await waitFor(() => expect(turns[1]).toEqual({ asset_ids: ids, quarters: 3 }))
  await key('r')
  await waitFor(() => expect(turns[2]).toEqual({ asset_ids: ['d'], quarters: 1 }))
})

it('resets only the open photo, or says how many', async () => {
  await openSmallProject(
    ['a', 'b', 'c'].map((name) => file(name, { exposure: { exposure: 1 } })),
    saving
  )
  await key('q')
  await key('g')
  await key('a', { ctrlKey: true })
  const all = await screen.findByRole('switch', { name: 'Edit all 3 selected photos' })
  expect(all).toBeChecked()
  fireEvent.click(all)
  expect(await screen.findByTitle('Reset removes all edits of this photo.')).toBeInTheDocument()

  fireEvent.click(all)
  fireEvent.click(await screen.findByRole('button', { name: 'Reset 3 photos' }))
  const message = await screen.findByText('Edits of 3 photos removed.')
  expect(screen.getByTitle('These photos have no edits.')).toBeInTheDocument()

  const notice = screen.getAllByRole('status').find((item) => item.contains(message))!
  fireEvent.click(within(notice).getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Reset 3 photos' })).toBeEnabled())
})

it('offers undo and retry together when Auto could not analyse every photo', async () => {
  const requests: string[][] = []
  const suggestion = { exposure: { exposure: 1, contrast: 1, highlights: 0, shadows: 0 } }
  await openSmallProject([file('a'), file('b')], {
    answer: (path, init) => {
      if (path.endsWith('/suggested-adjustments')) {
        requests.push(JSON.parse(String(init?.body)).asset_ids)
        return requests.length === 1 ? { a: suggestion } : { b: suggestion }
      }
      return acceptChanges(path, init)
    },
  })
  await key('q')
  await key('g')
  await key('a', { ctrlKey: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Auto exposure' }))
  const message = await screen.findByText(/1 photo corrected.*1 photo could not be analysed/)
  const alert = screen.getAllByRole('alert').find((item) => item.contains(message))!
  const warning = within(alert)
  expect(warning.getByRole('button', { name: 'Undo' })).toBeEnabled()
  fireEvent.click(warning.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(requests).toHaveLength(2))
  expect(requests[0].sort()).toEqual(['a', 'b'])
  expect(requests[1]).toEqual(['b'])
  expect(alert).not.toBeInTheDocument()
})

it('resets copies of a layer without replacing the other layers, with one undo', async () => {
  const sky = { id: 'sky', name: 'Sky', opacity: 0.5 }
  await openSmallProject(
    [
      file('a', { layers: [sky, { id: 'sea', name: 'Sea' }] }),
      file('b', { layers: [sky, { id: 'hill', name: 'Hill' }] }),
    ],
    saving
  )
  await key('q')
  await key('g')
  await key('a', { ctrlKey: true })
  expect(await screen.findByRole('switch', { name: 'Edit all 2 selected photos' })).toBeChecked()
  const reset = 'Reset values of layer “Sky”'
  fireEvent.click(await screen.findByRole('button', { name: reset }))
  expect(await screen.findByText('Values of layer “Sky” reset.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: reset })).toBeNull()

  await key('End')
  expect(await screen.findByRole('button', { name: 'Actions for Hill' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: reset })).toBeNull()
  await key('z', { ctrlKey: true })
  expect(await screen.findByRole('button', { name: reset })).toBeEnabled()
  await key('Home')
  expect(await screen.findByRole('button', { name: 'Actions for Sea' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: reset })).toBeEnabled()
})

it('leaves a slider its own keys, and gives the photos all others', async () => {
  await openSmallProject([file('a'), file('b')], saving)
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

it('counts the photos beside Actions as a circle adds or removes one and a normal click replaces them', async () => {
  await openSmallProject([file('a'), file('b'), file('c')])
  const bar = within(screen.getByRole('group', { name: 'Cull' }))
  const circle = await screen.findByRole('button', { name: 'Select b.jpg' })
  fireEvent.click(screen.getByRole('button', { name: 'Open a.jpg' }))
  const count = bar.getByText('1 selected')
  expect(count).toHaveAttribute('aria-live', 'polite')
  fireEvent.click(screen.getByRole('button', { name: 'Select a.jpg' }))
  expect(count).toHaveTextContent('1 selected')
  fireEvent.click(circle)
  expect(circle).toHaveAttribute('aria-pressed', 'true')
  expect(count).toHaveTextContent('2 selected')
  fireEvent.click(bar.getByRole('button', { name: 'Actions for these photos' }))
  expect(screen.getByRole('menuitem', { name: 'New project from 2 photos…' })).toBeVisible()
  fireEvent.click(bar.getByRole('button', { name: 'Actions for these photos' }))
  fireEvent.click(circle)
  expect(circle).toHaveAttribute('aria-pressed', 'false')
  expect(count).toHaveTextContent('1 selected')
  fireEvent.click(circle)
  fireEvent.click(screen.getByRole('button', { name: 'Open c.jpg' }))
  expect(circle).toHaveAttribute('aria-pressed', 'false')
  expect(count).toHaveTextContent('1 selected')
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
  await openSmallProject(
    ['a', 'b', 'c', 'd'].map((name) => file(name)),
    saving
  )
  await key('g')
  await key('End')
  await key('ArrowLeft', { shiftKey: true })
  await key('ArrowLeft', { shiftKey: true })
  expect(await screen.findByText('3 selected')).toBeInTheDocument()
  await key('ArrowRight', { shiftKey: true })
  expect(await screen.findByText('2 selected')).toBeInTheDocument()
  await key('p')
  const bar = within(screen.getByRole('group', { name: 'Cull' }))
  expect(await bar.findByText(/· 2 picked/)).toBeInTheDocument()
  expect(bar.getByText('2 selected')).toBeInTheDocument()
})

it('returns from a range to the current photo in the project grid with Escape', async () => {
  await openSmallProject(['a', 'b', 'c'].map((name) => file(name)))
  await key('g')
  const tile = (name: string) => screen.getByRole('button', { name: `Open ${name}.jpg` })
  const mark = (name: string) => screen.getByRole('button', { name: `Select ${name}.jpg` })
  fireEvent.click(tile('b'))
  expect(mark('b')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(tile('c'), { shiftKey: true })
  expect(screen.getByText('2 selected')).toBeInTheDocument()

  await key('c', { shiftKey: true })
  const comparison = await screen.findByRole('dialog', { name: 'Compare photos' })
  fireEvent.keyDown(comparison, { key: 'Escape' })
  await waitFor(() => expect(comparison).not.toBeInTheDocument())
  expect(screen.getByText('2 selected')).toBeInTheDocument()
  await key('Escape')
  expect(screen.queryByText('2 selected')).toBeNull()
  expect(mark('b')).toHaveAttribute('aria-pressed', 'false')
  expect(mark('c')).toHaveAttribute('aria-pressed', 'true')
  expect(tile('c')).toHaveFocus()
  fireEvent.click(tile('a'), { shiftKey: true })
  expect(screen.getByText('3 selected')).toBeInTheDocument()
})

it('removes only the remaining selection from the project with Delete', async () => {
  const removed: string[] = []
  const photos = [file('a'), file('b'), file('c')]
  await openSmallProject(photos, {
    answer(path, init) {
      if (path.endsWith('/projects/p/assets:remove')) {
        removed.push(...JSON.parse(String(init?.body)).asset_ids)
        return { changed: removed.length }
      }
      if (path.endsWith('/projects/p/assets')) return photos.filter((p) => !removed.includes(p.id))
    },
  })
  await key('g')
  await key('a', { ctrlKey: true })
  fireEvent.click(screen.getByRole('button', { name: 'Select c.jpg' }))
  expect(screen.getByText('2 selected')).toBeInTheDocument()
  await key('Escape')
  await key('Delete')
  await waitFor(() => expect(removed).toEqual(['a']))
  expect(screen.getByText(/removed from “Norway”. Still in the library/)).toBeInTheDocument()
})

it('keeps individual crops and layers across a whole selection, undo and redo', async () => {
  const count = MAX_CACHED_EDITS + 30
  const layers = [{ id: 'sky', name: 'Sky', adjustments: { exposure: { exposure: -1 } } }]
  const photos = Array.from({ length: count }, (_, i) =>
    file('photo-' + i, { crop: { rotation: (i % 5) + 1 }, layers })
  )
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
  const saved = (i: number) => outbox.waitingEdits('p', 'photo-' + i)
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
