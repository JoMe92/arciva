import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SecondFactorGate from '../../../features/auth/SecondFactorGate'
import type { SettingsSection } from '../../../shared/api/agent'
import * as auth from '../../../shared/api/auth'
import { goBackOnPage } from '../../../shared/back'
import GeneralSettingsDialog from '../GeneralSettingsDialog'

const user = vi.hoisted(() => ({ id: "1", is_owner: false, new_devices: 0 }))
const logout = vi.fn()
const noteChange = vi.fn()
vi.mock('../../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user, logout, noteChange }),
}))
vi.mock('../../../features/galleries/GalleryHostSettings', () => ({ default: () => null }))
vi.mock('../../../features/ai/AiSettings', () => ({ default: () => <h3>AI</h3> }))
vi.mock('../../../features/things/RecognitionSettings', () => ({ default: () => null }))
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
const requests = vi.fn(async (url: string, init?: RequestInit) => {
  if (init?.method === 'POST') return new Response(null, { status: 204 })
  return Response.json(
    url.endsWith('/auth/devices')
      ? [{ id: 'b', name: 'Chrome on Android', current: false, new: true }]
      : { photos: 0, bytes: 0 }
  )
})
beforeEach(() => {
  seen.length = 0
  user.is_owner = false
  user.new_devices = 0
  vi.stubGlobal('fetch', requests)
  Element.prototype.scrollIntoView = function () {
    seen.push(this.id)
  }
})
afterEach(() => {
  vi.restoreAllMocks()
  Element.prototype.scrollIntoView = original
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const parts = () => within(screen.getByRole('navigation', { name: 'Parts of the settings' }))
const settings = (onClose = vi.fn(), section?: SettingsSection) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>
      <Routes>
        <Route
          path="/"
          element={<GeneralSettingsDialog open section={section} onClose={onClose} />}
        />
        <Route path="*" element={<p>Left Settings</p>} />
      </Routes>
    </MemoryRouter>
    </QueryClientProvider>
  )

it('does not confirm a new device below the fold when opening and closing Settings', async () => {
  user.new_devices = 1
  const { unmount } = settings()
  await screen.findByRole('button', { name: 'Log out Chrome on Android' })
  expect(parts().getByRole('button', { name: 'General' })).toHaveAttribute('aria-current', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  unmount()
  const paths = requests.mock.calls.map(([url]) => new URL(url).pathname)
  expect(paths).not.toContain('/auth/devices:seen')
  expect(noteChange).not.toHaveBeenCalled()
})

it('leads to the parts, and marks the one that was chosen', () => {
  settings()
  expect(seen).toEqual([])
  const photos = parts().getByRole('button', { name: 'Photos' })
  fireEvent.click(photos)
  expect(seen).toEqual(['settings-photos'])
  expect(photos).toHaveAttribute('aria-current', 'true')
})

it('begins where a button leads to', () => {
  settings(vi.fn(), 'ai')
  expect(seen).toEqual(['settings-ai'])
  expect(parts().getByRole('button', { name: 'AI' })).toHaveAttribute('aria-current', 'true')
})

it('shows what is for the whole server only to its owner', () => {
  const { unmount } = settings()
  expect(parts().queryByRole('button', { name: 'Server' })).toBeNull()
  expect(screen.queryByText('Accounts of this server')).toBeNull()
  unmount()
  user.is_owner = true
  settings()
  expect(parts().getByRole('button', { name: 'Server' })).toBeInTheDocument()
  expect(screen.getByText('Accounts of this server')).toBeInTheDocument()
})

const button = (name: string) => screen.getByRole('button', { name })
const canUnload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

async function enterCode() {
  vi.spyOn(auth, 'prepareSecondFactor').mockResolvedValue({
    secret: 'ABCDEFGH',
    qr_code: 'data:image/svg+xml,x',
  })
  fireEvent.click(button('Turn on second factor…'))
  fireEvent.change(screen.getByLabelText('Your own password'), { target: { value: 'mine' } })
  fireEvent.click(button('Continue'))
  expect(button('Cancel')).toBeDisabled()
  expect(canUnload()).toBe(false)
  const field = await screen.findByLabelText('Code that the app shows')
  expect(button('Cancel')).toBeEnabled()
  fireEvent.change(field, { target: { value: '123456' } })
  return field
}

it.each(['optional', 'required'])(
  'protects the %s second factor until the codes are kept',
  async (kind) => {
    vi.spyOn(window.history, 'state', 'get').mockReturnValue({ idx: 2 })
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => undefined)
    const back = () => window.dispatchEvent(new PopStateEvent('popstate', { state: { idx: 1 } }))
    const close = vi.fn()
    const required = kind === 'required'
    if (required) render(<QueryClientProvider client={new QueryClient()}><SecondFactorGate /></QueryClientProvider>)
    else {
      user.is_owner = true
      settings(close)
    }
    let finish!: (result: { codes: string[] }) => void
    vi.spyOn(auth, 'turnOnSecondFactor').mockReturnValue(
      new Promise((resolve) => (finish = resolve))
    )
    await enterCode()
    expect(canUnload()).toBe(true)
    fireEvent.click(button('Turn on second factor'))

    const tryLeaving = () => {
      if (required) {
        expect(button('Log out')).toBeDisabled()
        fireEvent.click(button('Log out'))
        expect(logout).not.toHaveBeenCalled()
        expect(goBackOnPage()).toBe(true)
      } else {
        expect(button('Done')).toBeDisabled()
        expect(button('Close Settings')).toBeDisabled()
        expect(screen.getByRole('radio', { name: 'Deutsch' })).toBeDisabled()
        for (const name of ['Choose the app', 'Show devices']) {
          const link = screen.getByRole('link', { name })
          expect(link).toHaveAttribute('aria-disabled', 'true')
          expect(fireEvent.contextMenu(link)).toBe(false)
          fireEvent.click(link)
        }
        fireEvent.click(button('Done'))
        fireEvent.click(button('Close Settings'))
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
        expect(close).not.toHaveBeenCalled()
      }
      expect(canUnload()).toBe(false)
      back()
      expect(go).toHaveBeenCalledWith(1)
      go.mockClear()
    }
    tryLeaving()
    expect(button('Cancel')).toBeDisabled()
    fireEvent.click(button('Cancel'))
    finish({ codes: ['aaaa-bbbb-cccc'] })
    await screen.findByRole('list', { name: 'Recovery codes' })
    expect(screen.getByText(/Keep these codes/)).toHaveFocus()
    tryLeaving()
    expect(screen.getByText('aaaa-bbbb-cccc')).toBeVisible()
    fireEvent.click(button('I have kept them'))
    expect(screen.queryByRole('list', { name: 'Recovery codes' })).toBeNull()
    expect(canUnload()).toBe(true)
    back()
    expect(go).not.toHaveBeenCalled()
    if (required) {
      expect(noteChange).toHaveBeenCalledWith({ second_factor_missing: false })
      expect(goBackOnPage()).toBe(false)
    } else {
      expect(screen.getByRole('radio', { name: 'Deutsch' })).toBeEnabled()
      expect(button('Done')).toBeEnabled()
      fireEvent.click(button('Done'))
      expect(close).toHaveBeenCalledOnce()
    }
  }
)

it('allows cancelling again after a rejected code and keeps the entry for a retry', async () => {
  const close = vi.fn()
  settings(close)
  vi.spyOn(auth, 'turnOnSecondFactor').mockRejectedValue(new Error('Wrong code.'))
  const field = await enterCode()
  fireEvent.click(button('Turn on second factor'))
  expect(button('Cancel')).toBeDisabled()
  await screen.findByText('Wrong code.')
  expect(field).toBeInTheDocument()
  expect(field).toHaveValue('123456')
  expect(canUnload()).toBe(true)
  fireEvent.click(button('Cancel'))
  expect(button('Turn on second factor…')).toBeEnabled()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(close).toHaveBeenCalledOnce()
})
