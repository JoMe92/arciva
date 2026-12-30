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

it.each([
  ['Resize Project Overview panel', 'ArrowRight', 'ArrowLeft'],
  ['Resize photo panel', 'ArrowLeft', 'ArrowRight'],
])('keeps focus, photo and selection while using %s (SCREEN-9)', async (name, widen, narrow) => {
  await openSmallProject([file('a'), file('b'), file('c')])
  fireEvent.keyDown(document.body, { key: 'ArrowRight', shiftKey: true })
  const divider = screen.getByRole('separator', { name })
  expect(screen.getByRole('main')).toContainElement(divider)
  const width = () => Number(divider.getAttribute('aria-valuenow'))
  const initial = width()
  const marks = ['a', 'b', 'c'].map((id) =>
    screen.getByRole('button', { name: `Select ${id}.jpg` })
  )
  const press = (key: string, shiftKey = false) => {
    fireEvent.keyDown(divider, { key, shiftKey })
    expect(divider).toHaveFocus()
    expect(screen.getByText('2 of 3')).toBeInTheDocument()
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    for (const mark of marks) expect(mark).toBeInTheDocument()
    expect(marks.map((mark) => mark.getAttribute('aria-pressed'))).toEqual([
      'true',
      'true',
      'false',
    ])
  }
  divider.focus()
  press(widen)
  expect(width()).toBeGreaterThan(initial)
  press(narrow, true)
  expect(width()).toBe(initial)
  press('ArrowUp')
  press('ArrowDown', true)
  press('Enter')
  expect(divider).toHaveAttribute('aria-valuetext', 'Collapsed')
  press(narrow)
  expect(divider).toHaveAttribute('aria-valuetext', 'Collapsed')
  press(widen)
  expect(width()).toBe(initial)
  press(' ')
  expect(divider).toHaveAttribute('aria-valuetext', 'Collapsed')
  press(' ')
  expect(width()).toBe(initial)

  const current = screen.getByRole('button', { name: 'Open b.jpg' })
  current.focus()
  fireEvent.keyDown(current, { key: 'ArrowRight' })
  expect(screen.getByRole('button', { name: 'Open c.jpg' })).toHaveFocus()
  expect(screen.getByText('1 selected')).toBeInTheDocument()
})

it.each(['mask', 'repair'])(
  'keeps AltGr brackets on the %s brush and Alt on the panel',
  async (tool) => {
    await openSmallProject([file('photo')])
    const ctrlAlt = { ctrlKey: true, altKey: true }
    expect(fireEvent.keyDown(document.body, { key: '[', ...ctrlAlt })).toBe(true)
    fireEvent.keyDown(document.body, { key: 'q' })
    if (tool === 'mask') {
      fireEvent.click(await screen.findByRole('button', { name: 'New layer' }))
      const choice = screen.getByRole('dialog', { name: 'What do you want to edit?' })
      fireEvent.click(within(choice).getByRole('button', { name: /^Brush/ }))
    } else {
      fireEvent.click(await screen.findByRole('tab', { name: 'Retouch' }))
      fireEvent.click(screen.getByRole('button', { name: 'Heal' }))
    }
    const divider = screen.getByRole('separator', { name: 'Resize Project Overview panel' })
    const width = divider.getAttribute('aria-valuenow')
    const size = screen.getByRole('slider', { name: 'Size' }) as HTMLInputElement
    const initial = Number(size.value)
    size.focus()
    expect(fireEvent.keyDown(size, { key: 'Alt', ...ctrlAlt })).toBe(true)
    fireEvent.keyDown(size, { key: '[', ...ctrlAlt })
    if (tool === 'mask') {
      expect(screen.getByRole('button', { name: 'Add', pressed: true })).toBeInTheDocument()
    }
    fireEvent.keyUp(size, { key: 'Alt' })
    expect(Number(size.value)).toBeLessThan(initial)
    expect(divider).toHaveAttribute('aria-valuenow', width)
    const larger = new KeyboardEvent('keydown', {
      key: ']',
      altKey: true,
      modifierAltGraph: true,
      bubbles: true,
      cancelable: true,
    })
    expect(larger.getModifierState('AltGraph')).toBe(true)
    fireEvent(size, larger)
    expect(Number(size.value)).toBe(initial)
    expect(size).toHaveFocus()
    expect(size).toHaveAttribute('aria-keyshortcuts', '[ ]')
    expect(fireEvent.keyDown(size, { key: '.', ...ctrlAlt })).toBe(true)
    fireEvent.keyDown(size, { key: ']' })
    expect(Number(size.value)).toBeGreaterThan(initial)
    fireEvent.keyDown(size, { key: '[' })
    expect(Number(size.value)).toBe(initial)
    fireEvent.keyDown(size, { key: '[', altKey: true })
    expect(divider).toHaveAttribute('aria-valuetext', 'Collapsed')
    fireEvent.keyDown(size, { key: ']', altKey: true })
    expect(divider).toHaveAttribute('aria-valuenow', width)
    expect(Number(size.value)).toBe(initial)
  }
)
