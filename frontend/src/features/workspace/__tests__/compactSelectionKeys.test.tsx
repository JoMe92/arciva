import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import * as trash from '../../../shared/api/trash'
import * as outbox from '../../../shared/saving/outbox'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const key = (name: string, init = {}) =>
  act(async () => void fireEvent.keyDown(document.body, { key: name, ...init }))

const resize = (width: number) => {
  Object.assign(window, { innerWidth: width })
  fireEvent(window, new Event('resize'))
}

const button = (name: string) => screen.getByRole('button', { name })
const selected = () => screen.queryAllByRole('button', { name: /^Select .*\.jpg/, pressed: true })
const removeButton = () =>
  within(screen.getByRole('group', { name: 'Selected photos' })).getByRole('button', {
    name: 'Remove from project',
  })

it('shows what Ctrl+A selects before Delete removes it on a phone', async () => {
  const remove = vi.spyOn(trash, 'removeFromProject').mockResolvedValue({ changed: 2 })
  await openSmallProject([file('a'), file('b'), { ...file('hidden'), rejected: true }], {
    phone: true,
    found: /^2 photos/,
  })
  await key('a', { ctrlKey: true })
  expect(button('Done')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('2 selected')).toHaveAttribute('aria-live', 'polite')
  expect(selected()).toEqual([button('Select a.jpg'), button('Select b.jpg')])
  expect(removeButton()).toBeEnabled()
  await key('Delete')
  expect(remove).toHaveBeenCalledExactlyOnceWith('p', ['a', 'b'])
})

it('never restores a whole selection when a project changed on another device (SEL-9)', async () => {
  let finish!: (result: { changed: number }) => void
  const wait = new Promise<{ changed: number }>((resolve) => {
    finish = resolve
  })
  const remove = vi.spyOn(trash, 'removeFromProject').mockReturnValue(wait)
  const restore = vi.spyOn(trash, 'restoreToProject').mockResolvedValue({ changed: 2 })
  await openSmallProject([file('a'), file('b')], { phone: true, found: /^2 photos/ })
  await key('a', { ctrlKey: true })
  await key('Delete')
  expect(remove).toHaveBeenCalledExactlyOnceWith('p', ['a', 'b'])
  await key('z', { ctrlKey: true })
  expect(restore).not.toHaveBeenCalled()
  await act(async () => finish({ changed: 1 }))
  expect(await screen.findByText(/The list changed/)).toBeVisible()
  await key('z', { ctrlKey: true, shiftKey: true })
  expect(restore).not.toHaveBeenCalled()
  expect(remove).toHaveBeenCalledTimes(1)
})

it('ignores the current photo before choosing, with no ticks and after Done', async () => {
  const marks = vi.spyOn(outbox, 'queueMarks').mockImplementation(() => {})
  const remove = vi.spyOn(trash, 'removeFromProject').mockResolvedValue({ changed: 0 })
  await openSmallProject([file('a'), file('b')], { phone: true })
  const tryKeys = async () => {
    await key('4')
    await key('x')
    await key('Delete')
    expect(marks).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  }
  await tryKeys()
  fireEvent.click(button('Select'))
  expect(removeButton()).toBeDisabled()
  await tryKeys()
  await key('a', { metaKey: true })
  expect(selected()).toHaveLength(2)
  fireEvent.click(button('Done'))
  expect(selected()).toHaveLength(0)
  await tryKeys()
  resize(1024)
  expect(selected()).toHaveLength(1)
  resize(820)
  await tryKeys()

  fireEvent.click(button('Open b.jpg'))
  await screen.findByRole('button', { name: 'Back to all photos' })
  await key('4')
  expect(marks).toHaveBeenCalledExactlyOnceWith('p', ['b'], { rating: 4 })
})

it('keeps the grid selection after returning from a photo and widening the window', async () => {
  await openSmallProject([file('a'), file('b')], { phone: true })
  fireEvent.click(button('Open b.jpg'))
  fireEvent.click(await screen.findByRole('button', { name: 'Back to all photos' }))
  await screen.findByRole('button', { name: 'Select' })
  await key('a', { ctrlKey: true })
  resize(1024)
  expect(screen.getByText('2 selected')).toHaveAttribute('aria-live', 'polite')
  expect(selected()).toHaveLength(2)
})

it('keeps the range marked when crossing the compact breakpoint in either direction', async () => {
  const marks = vi.spyOn(outbox, 'queueMarks').mockImplementation(() => {})
  await openSmallProject([file('a'), file('b'), file('c')])
  await key('ArrowRight', { shiftKey: true })
  expect(screen.getByText('2 selected')).toBeInTheDocument()
  resize(820)
  expect(screen.getByText('2 selected')).toHaveAttribute('aria-live', 'polite')
  expect(selected()).toEqual([button('Select a.jpg'), button('Select b.jpg')])
  await key('End', { shiftKey: true })
  resize(1024)
  expect(screen.getByText('3 selected')).toHaveAttribute('aria-live', 'polite')
  expect(selected()).toHaveLength(3)
  expect(screen.queryByRole('group', { name: 'Selected photos' })).toBeNull()
  resize(390)
  expect(screen.getByText('3 selected')).toBeInTheDocument()
  await key('Escape')
  expect(button('Select')).toHaveAttribute('aria-pressed', 'false')
  await key('x')
  expect(marks).not.toHaveBeenCalled()
})

it('rates the marked range and leaves the next photo alone after X hides the range', async () => {
  const marks = vi.spyOn(outbox, 'queueMarks').mockImplementation(() => {})
  const remove = vi.spyOn(trash, 'removeFromProject').mockResolvedValue({ changed: 0 })
  await openSmallProject([file('a'), file('b'), file('c')], { phone: true })
  await key('ArrowRight', { shiftKey: true })
  expect(selected()).toEqual([button('Select a.jpg'), button('Select b.jpg')])
  expect(button('Select b.jpg')).toHaveFocus()
  await key('4')
  await key('x')
  expect(marks.mock.calls).toEqual([
    ['p', ['a', 'b'], { rating: 4 }],
    ['p', ['a', 'b'], { rejected: true }],
  ])
  expect(button('Select c.jpg')).toHaveAttribute('aria-pressed', 'false')
  expect(removeButton()).toBeDisabled()
  await key('5')
  await key('Delete')
  expect(marks).toHaveBeenCalledTimes(2)
  expect(remove).not.toHaveBeenCalled()
})

it('ignores photo shortcuts while the project panel covers the grid', async () => {
  const marks = vi.spyOn(outbox, 'queueMarks').mockImplementation(() => {})
  const remove = vi.spyOn(trash, 'removeFromProject').mockResolvedValue({ changed: 0 })
  await openSmallProject([file('a'), file('b')], { phone: true })
  fireEvent.click(button('Project'))
  await screen.findByRole('button', { name: 'Back to photos' })
  await key('a', { ctrlKey: true })
  await key('4')
  await key('Delete')
  expect(remove).not.toHaveBeenCalled()
  expect(marks).not.toHaveBeenCalled()
  fireEvent.click(button('Photos'))
  expect(await screen.findByRole('button', { name: 'Select' })).toBeInTheDocument()
})

it.each(['Enter', 'd'])(
  'shows a keyboard choice and limits ratings to the photo opened with %s',
  async (open) => {
    const marks = vi.spyOn(outbox, 'queueMarks').mockImplementation(() => {})
    await openSmallProject([file('a'), file('b')], { phone: true })
    await key('ArrowRight')
    expect(screen.getByText('1 selected')).toHaveAttribute('aria-live', 'polite')
    const second = button('Select b.jpg')
    expect(second).toHaveFocus()
    expect(second).toHaveAttribute('aria-pressed', 'true')
    await key('a', { ctrlKey: true })
    expect(selected()).toHaveLength(2)
    fireEvent.keyDown(second, { key: open })
    await screen.findByRole('button', { name: 'Back to all photos' })
    await key('4')
    expect(marks).toHaveBeenCalledExactlyOnceWith('p', ['b'], { rating: 4 })
  }
)
