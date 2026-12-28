import { act, configure, fireEvent, screen, waitFor } from '@testing-library/react'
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

it('ends the tool with its photo, also on a desktop', async () => {
  await openSmallProject(PHOTOS)
  fireEvent.keyDown(window, { key: 'd' })
  fireEvent.keyDown(window, { key: 'q' })
  await startTool(false)
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  await waitFor(async () => expect(await tool()).toHaveAttribute('aria-pressed', 'false'))
  fireEvent.keyDown(window, { key: 'ArrowLeft' })
  await settle()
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
