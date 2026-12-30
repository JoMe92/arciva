import { configure, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import * as share from '../../../shared/share'
import { usePageContext } from '../../agent/agentStore'
import * as creation from '../../creations/NewCreationDialog'
import * as output from '../deviceExport'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

configure({ asyncUtilTimeout: 20_000 })
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function contextMenu(target: HTMLElement, pointerType: string) {
  const event = new PointerEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    button: 2,
    pointerType,
  })
  fireEvent(target, event)
  expect(event.defaultPrevented).toBe(true)
}

const tile = (name: string) => screen.getByRole('button', { name: `Open ${name}.jpg` })
const mark = (name: string) => screen.getByRole('button', { name: `Select ${name}.jpg` })

async function leaveOneMarked(phone: boolean) {
  await openSmallProject([file('one'), file('two'), file('three')], { phone })
  if (phone) {
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(mark('one'))
  } else fireEvent.click(tile('one'))
  // The final tap unmarks a different photo from the last one touched.
  for (const id of ['two', 'three', 'three', 'two']) fireEvent.click(mark(id))
  expect(mark('one')).toHaveAttribute('aria-pressed', 'true')
  expect(mark('two')).toHaveAttribute('aria-pressed', 'false')
  expect(mark('three')).toHaveAttribute('aria-pressed', 'false')
}

it('keeps the marked photo through Export, the social preview and the finished file', async () => {
  const load = vi.spyOn(output, 'loadPhoto').mockResolvedValue({
    width: 640,
    height: 480,
    close: vi.fn(),
  } as unknown as ImageBitmap)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as null)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
    done(new Blob(['x'], { type: 'image/jpeg' }))
  )
  const download = vi.spyOn(share, 'downloadFiles').mockImplementation(() => {})
  await leaveOneMarked(true)
  const actions = within(screen.getByRole('group', { name: 'Selected photos' }))
  fireEvent.click(actions.getByRole('button', { name: 'Export' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Export 1 photo' }))
  fireEvent.click(dialog.getByRole('button', { name: /Social media image/ }))
  expect(load.mock.lastCall?.[0].id).toBe('one')
  const save = await screen.findByRole('button', { name: 'Download' })
  await waitFor(() => expect(save).toBeEnabled())
  fireEvent.click(save)
  await waitFor(() => expect(download).toHaveBeenCalledOnce())
  expect(download.mock.calls[0][0].map((item) => item.name)).toEqual(['one-portrait.jpg'])
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(mark('one')).toHaveAttribute('aria-pressed', 'true')
})

it('starts a draft from the one marked photo in the desktop Share menu', async () => {
  const dialog = vi.spyOn(creation, 'default')
  await leaveOneMarked(false)
  fireEvent.click(screen.getByRole('button', { name: 'Share and print' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'New collage, book or film…' }))
  expect(dialog.mock.lastCall?.[0].photos.map(({ id }) => id)).toEqual(['one'])
})

it('opens Edit on the marked photo after removing the others in the phone grid', async () => {
  await leaveOneMarked(true)
  const { result } = renderHook(() => usePageContext())
  const actions = within(screen.getByRole('group', { name: 'Selected photos' }))
  fireEvent.click(actions.getByRole('button', { name: 'Edit' }))
  await waitFor(() => expect(result.current.photo_id).toBe('one'))
})

it.each([false, true])('selects a held photo without opening a menu, phone: %s', async (phone) => {
  await openSmallProject([file('one'), file('two')], { phone })
  if (!phone) fireEvent.click(tile('one'))
  contextMenu(tile('two'), 'touch')
  expect(screen.queryByRole('menu')).toBeNull()
  expect(mark('two')).toHaveAttribute('aria-pressed', 'true')
  expect(mark('one')).toHaveAttribute('aria-pressed', 'false')
})

it.each(['mouse', 'pen'])('opens the photo menu with a %s', async (pointerType) => {
  await openSmallProject([file('one'), file('two')])
  fireEvent.click(tile('one'))
  contextMenu(tile('two'), pointerType)
  expect(screen.getByRole('menu', { name: 'Photo' })).toHaveTextContent('two.jpg')
})

it('still opens the menu when a finger holds the open photo', async () => {
  const photos = ['one', 'two'].map((id) => ({ ...file(id), preview_url: `/${id}.jpg` }))
  await openSmallProject(photos, { phone: true })
  fireEvent.click(tile('two'))
  const [opened] = await screen.findAllByRole('img', { name: 'two.jpg' })
  contextMenu(opened, 'touch')
  expect(screen.getByRole('menu', { name: 'Photo' })).toHaveTextContent('two.jpg')
})
