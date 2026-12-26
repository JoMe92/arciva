import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import GeneralSettingsDialog from '../GeneralSettingsDialog'

const user = vi.hoisted(() => ({ is_owner: false }))
vi.mock('../../../features/auth/AuthContext', () => ({ useAuth: () => ({ user }) }))
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({}) }))
vi.mock('react-router-dom', () => ({ Link: () => null }))
vi.mock('../../../features/galleries/GalleryHostSettings', () => ({ default: () => null }))
vi.mock('../../../features/ai/AiSettings', () => ({ default: () => <h3>AI</h3> }))
vi.mock('../../../features/things/RecognitionSettings', () => ({ default: () => null }))
vi.mock('../../../features/auth/AccountSettings', () => ({ default: () => null }))
vi.mock('../../../features/auth/ServerAccounts', () => ({
  default: () => <h3>Accounts of this server</h3>,
}))
vi.mock('../../AnalogSettings', () => ({ default: () => null }))
vi.mock('../../AppearanceSettings', () => ({ default: () => null }))
vi.mock('../../AppLockSettings', () => ({ default: () => null }))
vi.mock('../../BackupSettings', () => ({ default: () => null }))
vi.mock('../../DatabaseSettings', () => ({ default: () => null }))
vi.mock('../../NetworkSettings', () => ({ default: () => null }))
vi.mock('../../OriginalsSettings', () => ({ default: () => null }))
vi.mock('../../PairSettings', () => ({ default: () => null }))
vi.mock('../../UpdateSettings', () => ({ default: () => null }))
vi.mock('../../StorageSettings', () => ({ default: () => null }))

const seen: string[] = []
const original = Element.prototype.scrollIntoView
beforeEach(() => {
  seen.length = 0
  user.is_owner = false
  Element.prototype.scrollIntoView = function () {
    seen.push(this.id)
  }
})
afterEach(() => {
  Element.prototype.scrollIntoView = original
})

const parts = () => within(screen.getByRole('navigation', { name: 'Parts of the settings' }))

it('leads to the parts, and marks the one that was chosen', () => {
  render(<GeneralSettingsDialog open onClose={vi.fn()} />)
  expect(seen).toEqual([])
  const photos = parts().getByRole('button', { name: 'Photos' })
  fireEvent.click(photos)
  expect(seen).toEqual(['settings-photos'])
  expect(photos).toHaveAttribute('aria-current', 'true')
})

it('begins where a button leads to', () => {
  render(<GeneralSettingsDialog open section="ai" onClose={vi.fn()} />)
  expect(seen).toEqual(['settings-ai'])
  expect(parts().getByRole('button', { name: 'AI' })).toHaveAttribute('aria-current', 'true')
})

it('shows what is for the whole server only to its owner', () => {
  const { unmount } = render(<GeneralSettingsDialog open onClose={vi.fn()} />)
  expect(parts().queryByRole('button', { name: 'Server' })).toBeNull()
  expect(screen.queryByText('Accounts of this server')).toBeNull()
  unmount()
  user.is_owner = true
  render(<GeneralSettingsDialog open onClose={vi.fn()} />)
  expect(parts().getByRole('button', { name: 'Server' })).toBeInTheDocument()
  expect(screen.getByText('Accounts of this server')).toBeInTheDocument()
})
