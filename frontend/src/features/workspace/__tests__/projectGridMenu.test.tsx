import { configure, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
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
