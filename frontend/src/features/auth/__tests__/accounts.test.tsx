import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AccountSettings from '../AccountSettings'
import AuthGate from '../AuthGate'

const login = vi.hoisted(() => vi.fn())
vi.mock('../AuthContext', () => ({
  useAuth: () => ({ user: { id: '1', email: 'me@example.com' }, login, signup: vi.fn() }),
}))

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('accounts', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('offers an account only on a new server', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ open: true }))
    render(<AuthGate />)
    expect(await screen.findByText('Create the first account')).toBeTruthy()
    cleanup()
    vi.stubGlobal('fetch', async () => Response.json({ open: false }))
    render(<AuthGate />)
    await Promise.resolve()
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /create/i })).toBeNull()
  })

  it('logs in with what a password manager filled in silently', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ open: false }))
    login.mockRejectedValueOnce(new Error('Wrong email or password.'))
    render(<AuthGate />)
    const fill = (label: string, value: string) => {
      ;(screen.getByLabelText(label) as HTMLInputElement).value = value
    }
    fill('Email', 'me@example.com')
    fill('Password', 'short')
    press('Log in')
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong email or password.')
    expect(login).toHaveBeenCalledWith('me@example.com', 'short')
    expect(document.activeElement).toBe(screen.getByLabelText('Password'))
    press('Show password')
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('text')
  })

  it('changes the password after showing what was wrong', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)))
      return bodies.length === 1
        ? Response.json({ detail: 'The current password is wrong.' }, { status: 400 })
        : new Response(null, { status: 204 })
    })
    render(<AccountSettings />)
    expect(screen.getByText('me@example.com')).toBeTruthy()
    press('Change password')
    type(/Current password/, 'wrong')
    type(/New password/, 'new-password')
    press('Change password')
    expect((await screen.findByRole('alert')).textContent).toBe('The current password is wrong.')
    type(/Current password/, 'right')
    press('Change password')
    expect((await screen.findByRole('status')).textContent).toMatch(/devices are logged out/)
    expect(bodies[1]).toEqual({ current_password: 'right', new_password: 'new-password' })
  })

  it('adds an account', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ id: '2', email: 'you@example.com' }))
    render(<AccountSettings />)
    press('Add account')
    type(/Email/, 'you@example.com')
    type(/Password/, 'a-password')
    press('Add account')
    expect((await screen.findByRole('status')).textContent).toMatch(/you@example.com can log in/)
  })
})
