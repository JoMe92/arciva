import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { errorFrom } from '../../../shared/api/request'
import { DEVICES_KEY } from '../../../shared/api/auth'
import de from '../../../locales/de'
import { setTexts } from '../../../shared/i18n'
import AccountSettings from '../AccountSettings'
import AuthGate from '../AuthGate'
import NewDeviceNotice from '../NewDeviceNotice'
import SecondFactorGate from '../SecondFactorGate'
import ServerAccounts from '../ServerAccounts'

const auth = vi.hoisted(() => ({
  user: {
    id: '1',
    email: 'me@example.com',
    is_owner: true,
    second_factor: false,
    second_factor_required: false,
    new_devices: 0,
    login_changes: [] as string[],
  },
  login: vi.fn(),
  signup: vi.fn(),
  logout: vi.fn(),
  noteChange: vi.fn(),
}))
vi.mock('../AuthContext', () => ({ useAuth: () => auth }))

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const show = (page: ReactNode, client = new QueryClient()) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{page}</MemoryRouter>
    </QueryClientProvider>
  )

type Sent = { method: string; path: string; body: unknown }
/** Answers requests by "METHOD /path", and tells what was sent. */
function serve(answers: Record<string, unknown>) {
  const sent: Sent[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const { pathname, search } = new URL(url, 'http://localhost')
    const path = pathname + search
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    if (method !== 'GET') sent.push({ method, path, body })
    let answer = answers[`${method} ${path}`]
    if (typeof answer === 'function') answer = answer(body)
    if (answer instanceof Response) return answer
    return answer === undefined
      ? method === 'GET'
        ? Response.json([])
        : new Response(null, { status: 204 })
      : Response.json(answer)
  })
  return sent
}
const failure = (status: number, detail: string) => () => Response.json({ detail }, { status })

const phone = {
  id: 'b',
  name: 'Chrome on Android',
  current: false,
  new: true,
  last_seen_at: '2026-12-24T12:00:00Z',
  created_at: '2026-12-24T12:00:00Z',
}

/** jsdom has no layout. Report which marks have actually scrolled into view. */
function watchDevices() {
  const marks = new Map<Element, (ratio: number) => void>()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe: (target: Element) => void
      constructor(report: (entries: Partial<IntersectionObserverEntry>[]) => void) {
        this.observe = (target) =>
          marks.set(target, (ratio) =>
            report([{ target, isIntersecting: ratio > 0, intersectionRatio: ratio }])
          )
      }
      disconnect() {
        marks.clear()
      }
    }
  )
  return (mark: Element, ratio = 1) => act(async () => marks.get(mark)?.(ratio))
}

beforeEach(() => {
  Object.assign(auth.user, {
    is_owner: true,
    second_factor: false,
    second_factor_required: false,
    new_devices: 0,
  })
  auth.user.login_changes = []
})
afterEach(() => {
  cleanup()
  setTexts({})
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('log in', () => {
  const expectNoForm = () => {
    expect(document.querySelector('form, input, button[type="submit"]')).toBeNull()
    expect(screen.queryByText('Forgot your password?')).toBeNull()
    expect(auth.login).not.toHaveBeenCalled()
    expect(auth.signup).not.toHaveBeenCalled()
  }

  it.each([
    [360, true, true],
    [1440, true, false],
    [1440, false, false],
  ] as const)(
    'waits for the server at %i px before offering a password (new server: %s)',
    async (width, open, needsCode) => {
      vi.stubGlobal('innerWidth', width)
      vi.stubGlobal('matchMedia', () => ({ matches: width === 1440 }))
      let reply!: (answer: Response) => void
      vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (reply = resolve)))
      render(<AuthGate />)
      expect(screen.getByRole('status')).toHaveTextContent('Checking')
      expectNoForm()
      reply(Response.json({ open, needs_code: needsCode }))
      const email = await screen.findByLabelText('Email')
      if (width === 1440) expect(email).toHaveFocus()
      else expect(email).not.toHaveFocus()
      expect(screen.getByLabelText(/^Password/)).toHaveAttribute(
        'autocomplete',
        open ? 'new-password' : 'current-password'
      )
      expect(!!screen.queryByLabelText(/Setup code/)).toBe(needsCode)
    }
  )

  it.each([
    () => new Response('<html>Bad gateway</html>', { status: 502 }),
    () => new Response('<html>Network login</html>'),
    () => Response.json({ open: true }),
    () => Response.json({ open: 'false', needs_code: false }),
    () => Promise.reject(new TypeError('Failed to fetch')),
  ])('offers a fresh check when the server does not give a usable answer (%#)', async (failure) => {
    setTexts(de.texts, de.fromServer)
    const fetch = vi
      .fn()
      .mockImplementationOnce(failure)
      .mockResolvedValueOnce(Response.json({ open: true, needs_code: true }))
    vi.stubGlobal('fetch', fetch)
    render(<AuthGate />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/Konto/)
    expect(alert).not.toHaveTextContent(/Failed to fetch|Bad gateway|Network login/)
    expectNoForm()
    press('Erneut versuchen')
    expectNoForm()
    expect(await screen.findByLabelText(/Einrichtungscode/)).toBeVisible()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(auth.signup).not.toHaveBeenCalled()
  })

  it('lets the user retry a stalled check and ignores its late answer', async () => {
    let finish!: (answer: Response) => void
    const first = new Promise<Response>((resolve) => (finish = resolve))
    const fetch = vi
      .fn()
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce(Response.json({ open: false, needs_code: false }))
    vi.stubGlobal('fetch', fetch)
    vi.useFakeTimers()
    try {
      render(<AuthGate />)
      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(fetch.mock.calls[0][1].signal.aborted).toBe(true)
      expectNoForm()
      await act(async () => press('Try again'))
      expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
      await act(async () => finish(Response.json({ open: true, needs_code: true })))
      expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
    } finally {
      vi.useRealTimers()
    }
  })

  it('explains a different server at the same address before showing any fields', async () => {
    setTexts(de.texts, de.fromServer)
    serve({
      'GET /auth/signup': failure(
        502,
        'Another server answers at this address. If yours was set up anew, choose it again.'
      ),
    })
    render(<AuthGate />)
    expect(await screen.findByRole('alert')).toHaveTextContent('ein anderer Server')
    expectNoForm()
  })

  it('resumes when online without clearing an existing password or second factor', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ open: false, needs_code: false }))
    vi.stubGlobal('fetch', fetch)
    onlineManager.setOnline(false)
    try {
      render(<AuthGate />)
      expect(screen.getByRole('status')).toHaveTextContent('No connection')
      expectNoForm()
      expect(fetch).not.toHaveBeenCalled()
      act(() => onlineManager.setOnline(true))
      await screen.findByLabelText('Email')
      type(/Email/, 'me@example.com')
      type(/^Password/, 'right')
      auth.login.mockRejectedValueOnce(Object.assign(new Error('Enter the code'), { status: 428 }))
      press('Log in')
      const code = await screen.findByLabelText(/Code of your authenticator app/)
      expect(code).toHaveFocus()
      act(() => onlineManager.setOnline(false))
      act(() => onlineManager.setOnline(true))
      expect(screen.getByLabelText('Password')).toHaveValue('right')
      expect(code).toHaveFocus()
      expect(fetch).toHaveBeenCalledTimes(1)
    } finally {
      act(() => onlineManager.setOnline(true))
    }
  })

  it('keeps Change server available and ignores the earlier iOS server after a switch', async () => {
    vi.stubGlobal('location', new URL('arciva://server'))
    const app = {
      isNativePlatform: () => true,
      server: 'https://old.example.com',
      nativePromise: async () => ({ before: false }),
    }
    vi.stubGlobal('Capacitor', app)
    let finish!: (answer: Response) => void
    const first = new Promise<Response>((resolve) => (finish = resolve))
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockReturnValueOnce(first)
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(Response.json({ open: false, needs_code: false }))
    )
    const { rerender } = render(<AuthGate />)
    expect(screen.getByRole('button', { name: 'old.example.com · Change server' })).toBeVisible()
    app.server = 'https://new.example.com'
    rerender(<AuthGate />)
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: 'new.example.com · Change server' })).toBeVisible()
    await act(async () => finish(Response.json({ open: true, needs_code: true })))
    expectNoForm()
    fireEvent(window, new Event('online'))
    expect(await screen.findByLabelText('Password')).toHaveAttribute(
      'autocomplete',
      'current-password'
    )
  })

  describe.each([
    { heading: 'Log in', open: false },
    { heading: 'Create the first account', open: true },
  ])('$heading', ({ heading, open }) => {
    it.each([
      ['iOS', 'http://photos.lan:8000', true],
      ['iOS', 'https://photos.lan', false],
      ['iOS', 'http://photos.example.ts.net', false],
      ['browser', 'http://photos.lan:8000', true],
      ['browser', 'https://photos.lan', false],
      ['browser', 'http://localhost:8000', false],
    ])('checks the %s connection to %s', async (client, server, warns) => {
      vi.stubGlobal('location', new URL(client === 'iOS' ? 'arciva://server' : server))
      if (client === 'iOS') {
        vi.stubGlobal('Capacitor', {
          isNativePlatform: () => true,
          server,
          nativePromise: async () => ({ before: false }),
        })
      }
      serve({ 'GET /auth/signup': { open, needs_code: open } })
      render(<AuthGate />)
      const title = await screen.findByRole('heading', { name: heading })
      const warning = within(title.closest('form')!).queryByText(/can read your password/)
      if (warns) expect(warning).toBeVisible()
      else expect(warning).toBeNull()
    })
  })

  it('offers an account only on a new server', async () => {
    serve({ 'GET /auth/signup': { open: true, needs_code: false } })
    render(<AuthGate />)
    expect(await screen.findByText('Create the first account')).toBeTruthy()
    expect(screen.queryByLabelText(/Setup code/)).toBeNull()
    cleanup()
    serve({ 'GET /auth/signup': { open: false, needs_code: false } })
    render(<AuthGate />)
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /create/i })).toBeNull()
  })

  it('asks for the setup code of the server', async () => {
    serve({ 'GET /auth/signup': { open: true, needs_code: true } })
    render(<AuthGate />)
    fireEvent.change(await screen.findByLabelText(/Setup code/), { target: { value: ' ABCD ' } })
    type(/Email/, 'me@example.com')
    type(/^Password/, 'long enough to be safe')
    press('Create account')
    await waitFor(() =>
      expect(auth.signup).toHaveBeenCalledWith('me@example.com', 'long enough to be safe', 'ABCD')
    )
  })

  it('goes back to the setup code if that was wrong', async () => {
    serve({ 'GET /auth/signup': { open: true, needs_code: true } })
    render(<AuthGate />)
    fireEvent.change(await screen.findByLabelText(/Setup code/), { target: { value: 'wrong' } })
    type(/Email/, 'me@example.com')
    type(/^Password/, 'long enough to be safe')
    auth.signup.mockRejectedValueOnce(
      Object.assign(new Error('This setup code is wrong.'), { status: 403 })
    )
    press('Create account')
    await screen.findByRole('alert')
    expect(document.activeElement).toBe(screen.getByLabelText(/Setup code/))
    auth.signup.mockRejectedValueOnce(
      Object.assign(new Error('This password is too common.'), { status: 422 })
    )
    press('Create account')
    await screen.findByText('This password is too common.')
    expect(document.activeElement).toBe(screen.getByLabelText(/^Password/))
  })

  it('points to an invalid email instead of selecting the password', async () => {
    serve({ 'GET /auth/signup': { open: false, needs_code: false } })
    const detail = [{ loc: ['body', 'email'], type: 'value_error', msg: 'server validation' }]
    auth.login.mockRejectedValueOnce(await errorFrom(Response.json({ detail }, { status: 422 })))
    render(<AuthGate />)
    const email = await screen.findByLabelText('Email')
    type(/Email/, 'review@example.invalid')
    type(/^Password/, 'unchanged')
    press('Log in')
    const message = await screen.findByRole('alert')
    expect(message).toHaveTextContent('Enter a valid email address.')
    expect(email).toHaveFocus()
    expect(email).toHaveAccessibleDescription(message.textContent!)
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Password')).toHaveValue('unchanged')
    type(/Email/, 'review@example.com')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says what to do about a forgotten password', async () => {
    serve({ 'GET /auth/signup': { open: false, needs_code: false } })
    render(<AuthGate />)
    const help = await screen.findByText('Forgot your password?')
    expect(help.closest('details')).not.toHaveClass('border')
    fireEvent.click(help)
    expect(screen.getByText(/Ask the owner of this server/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'set it on the server' })).toBeTruthy()
  })

  it('logs in with what a password manager filled in silently', async () => {
    serve({ 'GET /auth/signup': { open: false, needs_code: false } })
    auth.login.mockRejectedValueOnce(new Error('Wrong email or password.'))
    render(<AuthGate />)
    await screen.findByLabelText('Email')
    const fill = (label: string, value: string) => {
      ;(screen.getByLabelText(label) as HTMLInputElement).value = value
    }
    fill('Email', 'me@example.com')
    fill('Password', 'short')
    press('Log in')
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong email or password.')
    expect(auth.login).toHaveBeenCalledWith('me@example.com', 'short', undefined)
    expect(document.activeElement).toBe(screen.getByLabelText('Password'))
    press('Show password')
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('text')
  })

  it('asks for the second factor after the password', async () => {
    serve({ 'GET /auth/signup': { open: false, needs_code: false } })
    auth.login.mockRejectedValueOnce(Object.assign(new Error('Enter the code'), { status: 428 }))
    render(<AuthGate />)
    await screen.findByLabelText('Email')
    type(/Email/, 'me@example.com')
    type(/^Password/, 'right')
    press('Log in')
    const field = await screen.findByLabelText(/Code of your authenticator app/)
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.change(field, { target: { value: '123456' } })
    press('Log in')
    await waitFor(() =>
      expect(auth.login).toHaveBeenLastCalledWith('me@example.com', 'right', '123456')
    )
  })
})

describe('own account', () => {
  it('changes the password after showing what was wrong', async () => {
    let tries = 0
    const sent = serve({
      'POST /auth/password': () =>
        tries++ ? undefined : failure(400, 'The current password is wrong.')(),
    })
    show(<AccountSettings />)
    expect(screen.getByText('You are logged in as me@example.com.')).toBeTruthy()
    press('Change password…')
    type(/Current password/, 'wrong')
    type(/New password/, 'a-new-password')
    const current = screen.getByLabelText('Current password')
    const next = screen.getByLabelText(/New password/)
    screen.getByRole('button', { name: 'Change password' }).focus()
    press('Change password')
    const error = await screen.findByRole('alert')
    expect(error).toHaveTextContent('The current password is wrong.')
    expect(current).toHaveFocus()
    expect(current).toHaveAttribute('aria-invalid', 'true')
    expect(current).toHaveAccessibleDescription('The current password is wrong.')
    expect(current).toHaveValue('wrong')
    expect(next).toHaveValue('a-new-password')
    expect(next).not.toHaveAttribute('aria-invalid')
    expect(current).toHaveAttribute('enterkeyhint', 'next')
    expect(next).toHaveAttribute('enterkeyhint', 'go')
    type(/Current password/, 'right')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(current).not.toHaveAttribute('aria-invalid')
    press('Change password')
    expect((await screen.findByRole('status')).textContent).toMatch(/devices are logged out/)
    expect(sent[1].body).toEqual({ current_password: 'right', new_password: 'a-new-password' })
  })

  it('points to a rejected new password and keeps the current one', async () => {
    const message = 'This password is easy to guess. Please choose another one.'
    serve({ 'POST /auth/password': failure(422, message) })
    show(<AccountSettings />)
    press('Change password…')
    type(/Current password/, 'mine')
    type(/New password/, 'aaaaaaaaaaaa')
    press('Change password')
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    const next = screen.getByLabelText(/New password/)
    expect(next).toHaveFocus()
    expect(next).toHaveAccessibleDescription(message)
    expect(screen.getByLabelText('Current password')).toHaveValue('mine')
  })

  it('keeps an unknown refusal on the form above its actions', async () => {
    const message = 'Password changes are unavailable.'
    serve({ 'POST /auth/password': failure(400, message) })
    show(<AccountSettings />)
    press('Change password…')
    type(/Current password/, 'mine')
    type(/New password/, 'a-new-password')
    press('Change password')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(message)
    expect(alert).toHaveClass('message', 'message--danger')
    expect(alert.nextElementSibling).toContainElement(
      screen.getByRole('button', { name: 'Cancel' })
    )
    expect(screen.getByLabelText('Current password')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByLabelText(/New password/)).toHaveValue('a-new-password')
  })

  it('turns on the second factor and shows the recovery codes once', async () => {
    const sent = serve({
      'POST /auth/second-factor': { secret: 'SECRETKEY', qr_code: 'data:image/svg+xml,x' },
      'PUT /auth/second-factor': { codes: ['aaaa-bbbb', 'cccc-dddd'] },
    })
    show(<AccountSettings />)
    // A button, because it takes steps, with the state beside it.
    expect(screen.getByText('Off')).toHaveClass('state-sign')
    press('Turn on second factor…')
    type(/Your own password/, 'mine')
    press('Continue')
    expect(await screen.findByAltText(/QR code/)).toBeTruthy()
    expect(screen.getByText('SECRETKEY')).toBeTruthy()
    type(/Code that the app shows/, '123456')
    press('Turn on second factor')
    const codes = await screen.findByRole('list', { name: 'Recovery codes' })
    expect(within(codes).getAllByRole('listitem')).toHaveLength(2)
    expect(sent.map(({ body }) => body)).toEqual([{ own_password: 'mine' }, { code: '123456' }])
    expect(auth.noteChange).toHaveBeenCalledWith({ second_factor: true })
    press('I have kept them')
    expect(screen.queryByText('aaaa-bbbb')).toBeNull()
  })

  it('turns off the second factor only with password and code', async () => {
    auth.user.second_factor = true
    let tries = 0
    const sent = serve({
      'POST /auth/second-factor:remove': () =>
        tries++ ? undefined : failure(400, 'This code is wrong or was used already.')(),
    })
    show(<AccountSettings />)
    expect(screen.getByText('On')).toHaveClass('state-sign')
    press('Turn off second factor…')
    type(/Your own password/, 'mine')
    type(/Code of the app/, '000000')
    press('Turn off second factor')
    const code = screen.getByLabelText(/Code of the app/)
    expect(await screen.findByRole('alert')).toHaveTextContent('This code is wrong')
    expect(code).toHaveFocus()
    expect(code).toHaveAccessibleDescription('This code is wrong or was used already.')
    expect(code).toHaveAttribute('enterkeyhint', 'go')
    expect(screen.getByLabelText('Your own password')).toHaveAttribute('enterkeyhint', 'next')
    type(/Code of the app/, '654321')
    press('Turn off second factor')
    await waitFor(() => expect(auth.noteChange).toHaveBeenCalledWith({ second_factor: false }))
    expect(sent[1]).toMatchObject({
      path: '/auth/second-factor:remove',
      body: { own_password: 'mine', code: '654321' },
    })
  })

  it('logs out another device', async () => {
    const device = {
      ip_address: '192.0.2.1',
      created_at: '2026-12-24T12:00:00Z',
      last_seen_at: '2026-12-24T12:00:00Z',
    }
    const sent = serve({
      'GET /auth/devices': [
        { ...device, id: 'a', name: 'Firefox on Linux', current: true, new: false },
        { ...device, id: 'b', name: 'Chrome on Android', current: false, new: true },
      ],
    })
    show(<AccountSettings />)
    fireEvent.click(await screen.findByRole('button', { name: 'Log out Chrome on Android' }))
    await waitFor(() =>
      expect(sent[0]).toMatchObject({ method: 'DELETE', path: '/auth/devices/b' })
    )
    expect(screen.queryByRole('button', { name: 'Log out Firefox on Linux' })).toBeNull()
    expect(screen.getByText('New')).toBeTruthy()
  })

  it('tells about a new device until the user has seen it', async () => {
    const sent = serve({})
    const { container } = show(<NewDeviceNotice />)
    expect(container).toBeEmptyDOMElement()
    cleanup()
    auth.user.new_devices = 1
    show(<NewDeviceNotice />)
    expect(screen.getByRole('alert')).toHaveTextContent('New device logged in')
    press('That was me')
    const seen = { new_devices: 0, login_changes: [] }
    await waitFor(() => expect(auth.noteChange).toHaveBeenCalledWith(seen))
    expect(sent).toEqual([{ method: 'POST', path: '/auth/devices:seen', body: undefined }])
  })

  it('can be closed without an answer', () => {
    const sent = serve({})
    auth.user.new_devices = 1
    const { unmount } = show(<NewDeviceNotice />)
    press('Ask me later')
    expect(screen.queryByRole('alert')).toBeNull()
    unmount()
    show(<NewDeviceNotice />)
    expect(screen.getByRole('alert')).toHaveTextContent('New device logged in')
    expect(sent).toHaveLength(0)
  })

  it('confirms the device when it comes into view in the dialog from the notice', async () => {
    const reveal = watchDevices()
    const sent = serve({ 'GET /auth/devices': [phone] })
    auth.user.new_devices = 1
    show(<NewDeviceNotice />)
    press('Look at the devices')
    const dialog = within(screen.getByRole('dialog', { name: 'Devices' }))
    const mark = await dialog.findByText('New')
    expect(sent).toHaveLength(0)
    await reveal(mark)
    await waitFor(() => expect(auth.noteChange).toHaveBeenCalledWith({ new_devices: 0 }))
    expect(sent).toEqual([{ method: 'POST', path: '/auth/devices:seen', body: { ids: ['b'] } }])
    expect(mark).toBeVisible()
  })

  it('waits for all new devices in Settings, including those further down', async () => {
    const reveal = watchDevices()
    const tablet = { ...phone, id: 'c', name: 'Safari on iPad' }
    const sent = serve({ 'GET /auth/devices': [phone, tablet] })
    auth.user.new_devices = 2
    show(<AccountSettings />)
    const [first, last] = await screen.findAllByText('New')
    await reveal(first)
    await reveal(last, 0.1)
    expect(sent).toHaveLength(0)
    await reveal(last)
    await waitFor(() => expect(sent[0].body).toEqual({ ids: ['b', 'c'] }))
    expect(sent).toHaveLength(1)
  })

  it('does not confirm a cached list when refreshing it fails', async () => {
    const reveal = watchDevices()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(DEVICES_KEY, [phone])
    const sent = serve({ 'GET /auth/devices': failure(503, 'Could not refresh the devices.') })
    auth.user.new_devices = 1
    show(<NewDeviceNotice />, client)
    press('Look at the devices')
    await reveal(screen.getByText('New'))
    await screen.findByText(
      'Could not load the phones and browsers. Could not refresh the devices.'
    )
    await reveal(screen.getByText('New'))
    press('Done')
    expect(screen.getByRole('alert')).toHaveTextContent('New device logged in')
    expect(sent).toHaveLength(0)
  })

  it.each([
    { new_devices: 2, login_changes: [] },
    { new_devices: 1, login_changes: ['password_changed'] },
  ])('keeps news that the list does not cover: %o', async (news) => {
    const reveal = watchDevices()
    const sent = serve({ 'GET /auth/devices': [phone] })
    Object.assign(auth.user, news)
    show(<NewDeviceNotice />)
    press('Look at the devices')
    await reveal(await screen.findByText('New'))
    press('Done')
    expect(screen.getByRole('alert')).toBeVisible()
    expect(sent).toHaveLength(0)
  })

  it('keeps the notice if the server knows of another login meanwhile', async () => {
    const reveal = watchDevices()
    serve({
      'GET /auth/devices': [phone],
      'POST /auth/devices:seen': failure(409, 'Account activity has changed.'),
    })
    auth.user.new_devices = 1
    show(<NewDeviceNotice />)
    press('Look at the devices')
    await reveal(await screen.findByText('New'))
    await screen.findByText('Account activity has changed.')
    press('Done')
    expect(screen.getByRole('alert')).toHaveTextContent('New device logged in')
    expect(auth.noteChange).not.toHaveBeenCalled()
  })

  it('tells about changes of the login on another device', () => {
    Object.assign(auth.user, { new_devices: 0, login_changes: ['password_changed', 'new kind'] })
    show(<NewDeviceNotice />)
    expect(screen.getByRole('alert')).toHaveTextContent(/^Your password was changedWas that you/)
  })
})

describe('accounts of the server', () => {
  const account = {
    id: '2',
    email: 'you@example.com',
    is_owner: false,
    locked: false,
    second_factor: true,
    created_at: '2026-12-24T12:00:00Z',
    last_seen_at: null,
    used_bytes: 5_000_000,
  }
  const mine = { ...account, id: '1', email: 'me@example.com', is_owner: true }

  it('are only for the owner', () => {
    auth.user.is_owner = false
    serve({})
    expect(show(<ServerAccounts />).container).toBeEmptyDOMElement()
  })

  it('adds an account', async () => {
    const sent = serve({ 'POST /auth/accounts': { id: '2', email: 'you@example.com' } })
    show(<ServerAccounts />)
    press('Add account…')
    type(/Email/, 'you@example.com')
    type(/^Password/, 'a-long-password')
    type(/Your own password/, 'mine')
    press('Add account')
    expect(await screen.findByText(/you@example.com can log in/)).toHaveAttribute('role', 'status')
    expect(sent[0].body).toEqual({
      email: 'you@example.com',
      password: 'a-long-password',
      own_password: 'mine',
    })
  })

  it('distinguishes the two passwords and the email when adding an account in German', async () => {
    setTexts(de.texts, de.fromServer)
    const errors = [
      failure(409, 'There is an account with this email address already.'),
      failure(422, 'This password is too close to your email address.'),
      failure(400, 'The current password is wrong.'),
    ]
    serve({ 'POST /auth/accounts': () => errors.shift()?.() })
    show(<ServerAccounts />)
    press('Konto hinzufügen…')
    type(/^E-Mail/, 'you@example.com')
    type(/^Passwort/, 'you@example.com')
    type(/Dein eigenes Passwort/, 'mine')
    const email = screen.getByLabelText('E-Mail')
    const password = screen.getByLabelText(/^Passwort/)
    const own = screen.getByLabelText('Dein eigenes Passwort')
    expect(email).toHaveAttribute('enterkeyhint', 'next')
    expect(password).toHaveAttribute('enterkeyhint', 'next')
    expect(own).toHaveAttribute('enterkeyhint', 'go')

    press('Konto hinzufügen')
    expect(await screen.findByRole('alert')).toHaveTextContent('Mit dieser E-Mail-Adresse')
    expect(email).toHaveFocus()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    type(/^E-Mail/, 'other@example.com')
    press('Konto hinzufügen')
    expect(await screen.findByRole('alert')).toHaveTextContent('Dieses Passwort ähnelt')
    expect(password).toHaveFocus()
    type(/^Passwort/, 'a-long-password')
    press('Konto hinzufügen')
    expect(await screen.findByRole('alert')).toHaveTextContent('Das aktuelle Passwort ist falsch.')
    expect(own).toHaveFocus()
    expect(own).toHaveAccessibleDescription('Das aktuelle Passwort ist falsch.')
    expect(email).toHaveValue('other@example.com')
    expect(password).toHaveValue('a-long-password')
    expect(own).toHaveValue('mine')
  })

  it.each([
    ['Lock account…', 'Lock account', 'lock', { locked: true }],
    ['Delete account…', 'Delete account', 'delete', {}],
    [
      'Set password…',
      'Set password',
      'password',
      { new_password: 'a-long-password', remove_second_factor: true },
    ],
  ])('%s asks for the own password', async (open, action, path, body) => {
    const sent = serve({ 'GET /auth/accounts': [mine, account] })
    show(<ServerAccounts />)
    // More than one action for a row: they are in its menu, deleting last.
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for you@example.com' }))
    expect(screen.getAllByRole('menuitem').map((entry) => entry.textContent)).toEqual([
      'Set password…',
      'Lock account…',
      'Delete account…',
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: open }))
    if (path === 'password') {
      type(/New password/, 'a-long-password')
      fireEvent.click(screen.getByLabelText(/Turn off the second factor/))
    }
    type(/Your own password/, 'mine')
    press(action)
    await screen.findByRole('status')
    expect(sent).toEqual([
      { method: 'POST', path: `/auth/accounts/2/${path}`, body: { own_password: 'mine', ...body } },
    ])
    // Nobody locks the owner out.
    expect(screen.queryByRole('button', { name: 'Actions for me@example.com' })).toBeNull()
  })
})

describe('a server that requires a second factor', () => {
  beforeEach(() => {
    auth.user.second_factor_required = true
  })

  it('explains why the second factor must stay on in account settings', () => {
    auth.user.second_factor = true
    serve({})
    show(<AccountSettings />)
    expect(screen.getByText('On')).toHaveClass('state-sign')
    expect(screen.queryByRole('button', { name: /Turn off second factor/ })).toBeNull()
    expect(screen.getByText('This server requires a second factor.')).toBeTruthy()
  })

  it('lets nobody go on before the recovery codes are kept', async () => {
    serve({
      'POST /auth/second-factor': { secret: 'ABCDEFGH', qr_code: 'data:image/svg+xml,x' },
      'PUT /auth/second-factor': { codes: ['aaaa-bbbb-cccc'] },
    })
    show(<SecondFactorGate />)
    press('Turn on second factor…')
    type(/password/i, 'my password')
    press('Continue')
    type((await screen.findByLabelText(/Code that the app shows/)) && /Code that/, '123456')
    // On this page it is the one thing to do, so its button is the filled one.
    expect(screen.getByRole('button', { name: 'Turn on second factor' })).toHaveClass(
      'btn--primary'
    )
    press('Turn on second factor')
    await screen.findByText('aaaa-bbbb-cccc')
    expect(auth.noteChange).not.toHaveBeenCalledWith({ second_factor_missing: false })
    press('I have kept them')
    expect(auth.noteChange).toHaveBeenCalledWith({ second_factor_missing: false })
  })
})
