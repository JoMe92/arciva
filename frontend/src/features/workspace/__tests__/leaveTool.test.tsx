import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { listenForBack } from '../../../shared/back'
import { openOutbox } from '../../../shared/saving/outbox'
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

const PHOTOS = ['a', 'b'].map((id) => ({ ...file(id), preview_url: `/${id}.jpg` }))

const button = (name: string | RegExp) => screen.findByRole('button', { name })
const press = async (name: string | RegExp) => fireEvent.click(await button(name))
/** Of the open photo, or of the edits. */
const ARROW = /^Back to (all )?photos$/
const inGrid = () => screen.queryByRole('button', { name: ARROW }) === null
const settle = () => act(() => new Promise((done) => setTimeout(done, 100)))
const tool = () => button('Remove')

/** A phone has the repairs beside the layers. */
const openRetouch = async (phone: boolean) => {
  fireEvent.click(await screen.findByRole('tab', { name: phone ? /^(Local|Layers)$/ : 'Retouch' }))
  if (phone) await press('Retouch')
}
const startTool = async (phone = true) => {
  await openRetouch(phone)
  fireEvent.click(await tool())
  await waitFor(async () => expect(await tool()).toHaveAttribute('aria-pressed', 'true'))
}
listenForBack()
const phoneBack = () => {
  const back = new Event('arciva:back', { cancelable: true })
  act(() => void window.dispatchEvent(back))
  return back.defaultPrevented
}

beforeEach(() => openOutbox('user'))
afterEach(async () => {
  await openOutbox(null)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('steps through photos after rotation and leaves the active tool alone', async () => {
  await openSmallProject(PHOTOS, { phone: true })
  fireEvent.click((await screen.findAllByRole('img', { name: /a\.jpg/ }))[0])
  await button(ARROW)
  expect(screen.getAllByRole('button', { name: 'Next photo' })).toHaveLength(1)
  Object.assign(window, { innerWidth: 844, innerHeight: 390 })
  fireEvent.resize(window)
  const header = within(screen.getByRole('banner'))
  expect(header.getByRole('button', { name: 'Previous photo' })).toBeDisabled()
  fireEvent.click(header.getByRole('button', { name: 'Next photo' }))
  expect(await header.findByText('2 of 2')).toBeInTheDocument()
  expect(header.getByRole('button', { name: 'Next photo' })).toBeDisabled()

  await press('Edit')
  fireEvent.click(header.getByRole('button', { name: 'Previous photo' }))
  expect(await header.findByText('1 of 2')).toBeInTheDocument()
  await startTool()
  expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull()
  await press('Remove')
  expect(await header.findByRole('button', { name: 'Next photo' })).toBeEnabled()
})

it('steps through photos beside the count below the photo on a desktop', async () => {
  await openSmallProject(PHOTOS)
  fireEvent.keyDown(window, { key: 'd' })
  const bar = within(screen.getByRole('group', { name: 'Cull' }))
  fireEvent.click(bar.getByRole('button', { name: 'Next photo' }))
  expect(await bar.findByText('2 of 2')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Previous photo' })).toHaveLength(1)
  fireEvent.keyDown(window, { key: 'f' })
  expect(screen.queryByRole('button', { name: 'Previous photo' })).toBeNull()
})

it.each([
  ['the arrow', () => press(ARROW)],
  ['"Photos" in the navigation', () => press('Photos')],
])('goes back to the photos with a tool on, by %s', async (_, leave) => {
  await openSmallProject(PHOTOS, { phone: true })
  await press('Edit')
  await startTool()

  await leave()
  await settle()
  expect(inGrid()).toBe(true)
  // Nothing is left for it to end.
  expect(phoneBack()).toBe(false)

  await press('Edit')
  await openRetouch(true)
  expect(await tool()).toHaveAttribute('aria-pressed', 'false')
})

it('ends the tool with the back of the phone, and leaves the way back to the app after that', async () => {
  await openSmallProject(PHOTOS, { phone: true })
  await press('Edit')
  await startTool()
  expect(phoneBack()).toBe(true)
  await waitFor(async () => expect(await tool()).toHaveAttribute('aria-pressed', 'false'))
  expect(phoneBack()).toBe(false)
})

it('leaves an open photo with one step after its tool was left on', async () => {
  await openSmallProject(PHOTOS, { phone: true })
  fireEvent.click((await screen.findAllByRole('img', { name: /b\.jpg/ }))[0])
  await button('Back to all photos')
  await press('Edit')
  await startTool()
  await press('Info')
  await settle()
  expect(phoneBack()).toBe(false)
  await press('Photos')
  await settle()
  await press(ARROW)
  await settle()
  expect(inGrid()).toBe(true)
})

const editOnDesktop = async () => {
  await openSmallProject(PHOTOS)
  fireEvent.keyDown(window, { key: 'd' })
  fireEvent.keyDown(window, { key: 'q' })
}

const startOnDesktop = async () => {
  await editOnDesktop()
  await startTool(false)
}

it('keeps the photo and its tool until Escape gives the arrow keys back', async () => {
  await startOnDesktop()
  const first = await button(/^View a\.jpg/)
  const second = await button(/^View b\.jpg/)
  // The tool sees a real key on its way from the focused control to the page shortcuts.
  const remove = await tool()
  remove.focus()
  const key = (event: KeyboardEventInit) => fireEvent.keyDown(document.activeElement!, event)
  for (const event of [
    { key: 'ArrowRight' },
    { key: 'End' },
    { key: '#', shiftKey: true, code: 'Digit3' },
  ]) {
    key(event)
    expect(first).toHaveAttribute('aria-current', 'true')
    expect(await tool()).toHaveAttribute('aria-pressed', 'true')
  }
  key({ key: 'Escape' })
  expect(await tool()).toHaveAttribute('aria-pressed', 'false')
  key({ key: 'ArrowRight' })
  expect(second).toHaveAttribute('aria-current', 'true')
})

it('ends the tool when another photo is opened from the film strip', async () => {
  await startOnDesktop()
  await press(/^View b\.jpg/)
  expect(await tool()).toHaveAttribute('aria-pressed', 'false')
  await press(/^View a\.jpg/)
  expect(await tool()).toHaveAttribute('aria-pressed', 'false')
})

it.each([
  ['Retouch', 'Retouch'],
  ['Collapse photo panel', 'Expand photo panel'],
])('ends the tool when its controls disappear with %s', async (close, open) => {
  await startOnDesktop()
  await press(close)
  expect(phoneBack()).toBe(false)
  await press(open)
  expect(await tool()).toHaveAttribute('aria-pressed', 'false')
})

it('ends the tool in photo-only view so one Escape brings back the controls', async () => {
  await startOnDesktop()
  fireEvent.keyDown(window, { key: 'f' })
  expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(await tool()).toHaveAttribute('aria-pressed', 'false')
})

it('ends picking a color when its controls disappear, but not with another section', async () => {
  await editOnDesktop()
  fireEvent.click(await screen.findByRole('tab', { name: 'Color' }))
  await press('Point Color')
  await press('Take a color')
  await press('HSL')
  await press('HSL')
  expect(screen.getAllByText('Tap the color in the photo.').length).toBeGreaterThan(0)
  fireEvent.click(await screen.findByRole('tab', { name: 'Light' }))
  expect(phoneBack()).toBe(false)
  fireEvent.click(await screen.findByRole('tab', { name: 'Color' }))
  expect(await button('Take a color')).toBeEnabled()
})

it('ends retouching when a phone shows another tool in the same part', async () => {
  await openSmallProject(PHOTOS, { phone: true })
  await press('Edit')
  await startTool()
  await press('Layers')
  expect(phoneBack()).toBe(false)
  await press('Retouch')
  expect(await tool()).toHaveAttribute('aria-pressed', 'false')
})

it('takes a stroke from the browser, which would swallow the next tap', async () => {
  await openSmallProject(PHOTOS, { phone: true })
  await press('Edit')
  await startTool()
  const photo = document.querySelector('.object-contain')!
  // It is false once the page has taken it.
  expect(fireEvent.touchMove(photo)).toBe(false)
  expect(fireEvent.touchMove(await button(ARROW))).toBe(true)
})
