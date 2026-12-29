import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { NEW_EDITS } from '../../../shared/api/newEdits'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))
// Drawing lines needs the renderer, opening the tool does not.
vi.mock('../perspective/geometry', async (original) => ({
  ...(await original<object>()),
  useGeometryReady: () => true,
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function cancelValue(label: string) {
  const button = screen.getByRole('button', { name: new RegExp(`^${label} .*enter a number`) })
  const name = button.getAttribute('aria-label')!
  fireEvent.click(button)
  const field = screen.getByRole('textbox', { name: `${label} value` })
  expect(field).toHaveFocus()
  fireEvent.change(field, { target: { value: '27' } })
  fireEvent.keyDown(field, { key: 'Escape' })
  expect(field).not.toBeInTheDocument()
  const value = screen.getByRole('button', { name })
  await waitFor(() => expect(value).toHaveFocus())
  return value
}

it('cancels the number before putting the brush away', async () => {
  await openSmallProject([file('brush')])
  fireEvent.keyDown(document.body, { key: 'q' })
  fireEvent.click(await screen.findByRole('button', { name: 'New layer' }))
  const choice = screen.getByRole('dialog', { name: 'What do you want to edit?' })
  fireEvent.click(within(choice).getByRole('button', { name: /^Brush/ }))
  const tools = screen.getByRole('group', { name: 'Mask tools' })
  const brush = within(tools).getByRole('button', { name: 'Brush', pressed: true })
  const value = await cancelValue('Size')
  fireEvent.keyDown(value, { key: 'Delete' })
  expect(brush).toBeInTheDocument()
  expect(brush).toHaveAttribute('aria-pressed', 'true')
  fireEvent.keyDown(value, { key: 'Escape' })
  expect(brush).toHaveAttribute('aria-pressed', 'false')
})

it('leaves the lines open while cancelling a value on a phone', async () => {
  // Drawing lines needs a preview and a server that can save the lines.
  const photo = { ...file('lines'), thumb_url: '/lines.jpg' }
  await openSmallProject([photo, file('other')], {
    phone: true,
    answer: (path) => (path.endsWith('/features') ? { features: [NEW_EDITS] } : undefined),
  })
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  fireEvent.click(await screen.findByRole('tab', { name: 'Crop' }))
  fireEvent.click(screen.getByRole('button', { name: 'Geometry' }))
  const draw = screen.getByRole('button', { name: 'Draw lines' })
  await waitFor(() => expect(draw).toBeEnabled())
  fireEvent.click(draw)
  const done = screen.getByRole('button', { name: 'Done' })
  const value = await cancelValue('Vertical')
  expect(done).toBeInTheDocument()
  fireEvent.keyDown(value, { key: 'Escape' })
  expect(done).not.toBeInTheDocument()
})

it('closes the menu before ending the crop', async () => {
  await openSmallProject([file('crop')])
  fireEvent.keyDown(document.body, { key: 'q' })
  fireEvent.click(await screen.findByRole('tab', { name: 'Crop' }))
  fireEvent.click(screen.getByRole('button', { name: 'Crop photo' }))
  const done = screen.getByRole('button', { name: 'Done' })
  fireEvent.click(screen.getByRole('button', { name: /^Angle .*enter a number/ }))
  const angle = screen.getByRole('textbox', { name: 'Angle value' })
  fireEvent.change(angle, { target: { value: '2' } })
  fireEvent.keyDown(angle, { key: 'Enter' })
  const value = screen.getByRole('button', { name: /^Angle \+2\.0°/ })
  await waitFor(() => expect(value).toHaveFocus())
  const more = screen.getByRole('button', { name: 'More actions' })
  fireEvent.click(more)
  const menu = screen.getByRole('menu', { name: 'More actions' })
  fireEvent.keyDown(within(menu).getAllByRole('menuitem')[0], { key: 'Escape' })
  expect(menu).not.toBeInTheDocument()
  expect(more).toHaveFocus()
  expect(done).toBeInTheDocument()
  fireEvent.keyDown(more, { key: 'Escape' })
  expect(done).not.toBeInTheDocument()
  expect(screen.getByRole('slider', { name: 'Angle' })).toHaveValue('0')
})

it('keeps Delete in a value field or on the slider until focus returns to the photos', async () => {
  const remove = vi.fn(() => ({ changed: 1 }))
  await openSmallProject([file('first'), file('second')], {
    answer: (path) => (path.endsWith('/assets:remove') ? remove() : undefined),
  })
  fireEvent.keyDown(document.body, { key: 'q' })
  fireEvent.click(await screen.findByRole('button', { name: /^Exposure .*enter a number/ }))
  const field = screen.getByRole('textbox', { name: 'Exposure value' })
  fireEvent.keyDown(field, { key: '4' })
  expect(screen.getByRole('button', { name: 'Rate 4 stars' })).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  expect(fireEvent.keyDown(field, { key: '[', altKey: true })).toBe(true)
  expect(fireEvent.keyDown(field, { key: 'Delete' })).toBe(true)
  const slider = screen.getByRole('slider', { name: 'Exposure' })
  act(() => slider.focus())
  expect(slider).toHaveFocus()
  await act(async () => void fireEvent.keyDown(slider, { key: 'Delete' }))
  expect(remove).not.toHaveBeenCalled()
  fireEvent.pointerUp(slider)
  expect(slider).not.toHaveFocus()
  await act(async () => void fireEvent.keyDown(document.body, { key: 'Delete' }))
  expect(remove).toHaveBeenCalledOnce()
})
