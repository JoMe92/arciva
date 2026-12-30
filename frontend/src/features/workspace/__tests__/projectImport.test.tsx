import { configure, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import * as uploads from '../../hub/importPhotos'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

configure({ asyncUtilTimeout: 10_000 })
vi.setConfig({ testTimeout: 60_000 })

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each([false, true])(
  'SCREEN-3 imports into the open project from its header (phone %s)',
  async (phone) => {
    const start = vi.spyOn(uploads, 'startImport').mockImplementation(() => {})
    const { client } = await openSmallProject([file('one'), file('two')], { phone })
    const title = await screen.findByRole('button', { name: 'Norway' })
    const header = within(title.closest('header')!)
    const button = header.getByRole('button', { name: 'Import photos into this project' })
    expect(button).toHaveAttribute('aria-haspopup', 'dialog')
    const filters = header.queryByRole('button', { name: /^Filters/ })
    if (phone) expect(filters).toBeNull()
    else expect(filters).toBeInTheDocument()
    fireEvent.click(button)
    const dialog = within(screen.getByRole('dialog', { name: 'Import photos into “Norway”' }))
    expect(dialog.getByText('From the library')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: '/' })
    expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull()
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = vi.fn(() => 'blob:three')
        static revokeObjectURL = vi.fn()
      }
    )
    const photo = new File(['three'], 'three.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Photos to import'), { target: { files: [photo] } })
    expect(start).not.toHaveBeenCalled()
    fireEvent.click(dialog.getByRole('button', { name: 'Import 1 photo' }))
    expect(start).toHaveBeenCalledExactlyOnceWith([photo], client, 'p')
  }
)

it('SCREEN-3 keeps filters next to the sort order on the phone grid', async () => {
  await openSmallProject([file('one'), file('two')], { phone: true })
  const grid = within(screen.getByRole('main'))
  const filter = grid.getByRole('button', { name: /^Filters/ })
  const sort = grid.getByRole('combobox', { name: 'Sort' })
  expect(filter.previousElementSibling).toContainElement(sort)
  filter.focus()
  fireEvent.click(filter)
  const dialog = screen.getByRole('dialog', { name: 'Filters' })
  expect(dialog).toHaveFocus()
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(filter).toHaveFocus()

  fireEvent.keyDown(filter, { key: '/' })
  expect(filter).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('searchbox', { name: 'Search photos' })).toHaveFocus()
})
