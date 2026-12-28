import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openOutbox } from '../../../shared/saving/outbox'
import { useThumbRender } from '../worker/useThumbRender'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))
vi.mock('../worker/useThumbRender', () => ({ useThumbRender: vi.fn(() => null) }))
vi.setConfig({ testTimeout: 60_000 })

beforeEach(() => openOutbox('user'))
afterEach(async () => {
  await openOutbox(null)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shows the photos of the export with their edits', async () => {
  const photos = [file('plain'), file('bright', { exposure: { exposure: 1 } })].map((photo) => ({
    ...photo,
    thumb_url: `/${photo.id}/thumb`,
  }))
  await openSmallProject(photos)
  fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })
  vi.mocked(useThumbRender).mockClear()
  fireEvent.keyDown(window, { key: 'e' })
  const dialog = await screen.findByRole('dialog', { name: /^Export/ })
  await within(dialog).findByRole('button', { name: 'Export' })
  const shown = new Map(
    vi.mocked(useThumbRender).mock.calls.map(([id, , adjustments]) => [id, adjustments])
  )
  // The one of the filmstrip and not only the file, which has no name here.
  expect(within(dialog).getByAltText('bright.jpg')).toBeInTheDocument()
  expect(shown.get('bright')?.exposure).toMatchObject({ exposure: 1 })
})
