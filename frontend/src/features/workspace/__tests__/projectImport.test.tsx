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
    fireEvent.click(button)
    const dialog = within(screen.getByRole('dialog', { name: 'Import photos into “Norway”' }))
    expect(dialog.getByText('From the library')).toBeInTheDocument()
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
  const filter = within(screen.getByRole('main')).getByRole('button', { name: /^Filters/ })
  fireEvent.click(filter)
  expect(screen.getByRole('dialog', { name: 'Filters' })).toBeInTheDocument()
})
