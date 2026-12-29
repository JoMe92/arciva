import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker from '../../../../public/share-target.js?raw'
import { SESSION_ENDED } from '../../../shared/api/request'
import { forgetRequests, putUnsent, setDraft, useDraft, useUnsent } from '../../agent/agentStore'
import { AuthProvider, useAuth } from '../../auth/AuthContext'
import { loadSharedPhotos } from '../sharedPhotos'

/** Photos that wait in a browser, from the service worker to the page of whoever is logged in. */

let stored: Map<string, Map<string, Response>>
/** Who the server says is logged in. */
let account: string | null

const pathOf = (key: string | Request) =>
  new URL(typeof key === 'string' ? key : key.url, 'https://arciva.test').href

function cacheOf(name: string) {
  const entries = stored.get(name) ?? new Map<string, Response>()
  stored.set(name, entries)
  return {
    put: async (key: string, response: Response) => void entries.set(pathOf(key), response),
    match: async (key: string | Request) => entries.get(pathOf(key))?.clone(),
    delete: async (key: string | Request) => entries.delete(pathOf(key)),
    keys: async () => [...entries.keys()].map((url) => ({ url })),
  }
}

/** What the service worker does when another app shares a photo. */
function loadWorker() {
  const listeners: ((event: unknown) => void)[] = []
  const scope = { addEventListener: (_: string, tell: () => void) => listeners.push(tell) }
  // The file of the app itself, as the browser loads it.
  new Function('self', 'caches', worker)(scope, caches)
  return listeners
}
let listeners: ReturnType<typeof loadWorker>

async function share(name: string) {
  let answer: Promise<Response> | undefined
  const photos = [new File([name], name, { type: 'image/jpeg' })]
  const request = {
    method: 'POST',
    url: 'https://arciva.test/share',
    formData: async () => ({ getAll: () => photos }),
  }
  listeners.forEach((tell) =>
    tell({ request, respondWith: (now: Promise<Response>) => (answer = now) })
  )
  // Not in this environment: an address without the host.
  await Promise.resolve(answer).catch(() => undefined)
}

function Waiting() {
  const [names, setNames] = useState('…')
  useEffect(() => {
    loadSharedPhotos().then(
      ({ photos, lost }) =>
        setNames(`${photos.map(({ file }) => file.name).join(' ')}, ${lost} lost`),
      () => setNames('failed')
    )
  }, [])
  return <p>Waiting: {names}</p>
}

function Page() {
  const { user, login, logout } = useAuth()
  const draft = useDraft()
  const unsent = useUnsent()
  return user ? (
    <>
      <p>I am {user.id}</p>
      <Waiting />
      <p>Written: {[draft, ...unsent.map(({ text }) => text)].join(' ')}</p>
      <button onClick={() => void logout()}>Log out</button>
    </>
  ) : (
    <button onClick={() => void login('', '')}>Log in</button>
  )
}

/** Opens the page anew. */
function open() {
  cleanup()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Page />
      </AuthProvider>
    </QueryClientProvider>
  )
}
async function login(who: string) {
  const button = await screen.findByRole('button', { name: 'Log in' })
  account = who
  fireEvent.click(button)
  await screen.findByText(`I am ${who}`)
}
const expire = () => {
  account = null
  act(() => void window.dispatchEvent(new Event(SESSION_ENDED)))
}
const sees = (text: string) =>
  waitFor(() => expect(screen.getByText(/^Waiting/).textContent).toBe(`Waiting: ${text}`))

beforeEach(() => {
  stored = new Map()
  account = null
  vi.stubGlobal('caches', {
    open: async (name: string) => cacheOf(name),
    delete: async (name: string) => stored.delete(name),
  })
  listeners = loadWorker()
  vi.stubGlobal('fetch', async () =>
    account
      ? Response.json({ id: account, email: `${account}@example.com` })
      : Response.json({ detail: 'Not authenticated' }, { status: 401 })
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  forgetRequests()
})

/** What an earlier version has kept, without a word about whose it is. */
const keptEarlier = async () =>
  (await caches.open('arciva-shared')).put(
    `/shared-photos/${Date.now()}-0000`,
    new Response('old.jpg', { headers: { 'X-File-Name': 'old.jpg' } })
  )
const names = () =>
  [...(stored.get('arciva-shared')?.values() ?? [])].map((kept) => kept.headers.get('X-File-Name'))

it('shows them to the account that was logged in when they were shared', async () => {
  open()
  await login('a')
  await share('of-a.jpg')
  open()
  await sees('of-a.jpg, 0 lost')
})

it('does not show them to another account after the login has expired', async () => {
  open()
  await login('a')
  // Both shares can arrive in the same millisecond.
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now())
  await share('of-a.jpg')
  expire()
  await share('later-of-a.jpg')
  clock.mockRestore()
  await login('b')
  await sees(', 0 lost')
  await share('of-b.jpg')
  open()
  await sees('of-b.jpg, 0 lost')

  // They are not lost for the account that shared them, also if the other one logs out.
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  await login('a')
  await sees('of-a.jpg later-of-a.jpg, 0 lost')
})

it('does not show them to another account that logged in elsewhere, after a new start', async () => {
  open()
  await login('a')
  await share('of-a.jpg')
  account = 'b'
  open()
  await sees(', 0 lost')
})

it('keeps what is shared without a login for the next one, and only for that', async () => {
  open()
  await screen.findByRole('button', { name: 'Log in' })
  await waitFor(() => expect(stored.get('arciva-shared-owner')?.size).toBe(1))
  await share('early.jpg')
  await login('a')
  await sees('early.jpg, 0 lost')
  expire()
  await login('b')
  await sees(', 0 lost')
})

it('keeps nothing for the next account after a logout', async () => {
  open()
  await login('a')
  await share('of-a.jpg')
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  await screen.findByRole('button', { name: 'Log in' })
  expect(names()).toEqual([])
  await share('after.jpg')
  await login('b')
  await sees('after.jpg, 0 lost')
})

it('shows nobody what an earlier version has kept, and says that it is missing', async () => {
  await keptEarlier()
  open()
  await screen.findByRole('button', { name: 'Log in' })
  await waitFor(() => expect(stored.get('arciva-shared-owner')?.size).toBe(1))
  expect(names()).toEqual(['old.jpg'])
  await login('b')
  await sees(', 1 lost')
  expect(names()).toEqual([])
})

it('forgets after a week what nobody came back for', async () => {
  open()
  await login('a')
  await share('of-a.jpg')
  const later = Date.now() + 8 * 24 * 60 * 60 * 1000
  const clock = vi.spyOn(Date, 'now').mockReturnValue(later)
  open()
  await sees(', 0 lost')
  clock.mockRestore()
  expect(names()).toEqual([])
})

it.each([
  ['a', 'My wedding Another secret'],
  ['b', ''],
])('keeps what was written to the assistant only for the same account: %s', async (next, text) => {
  open()
  await login('a')
  act(() => {
    setDraft('My wedding')
    const unsent = { id: 'r1', chat: 'c1', context: {}, pictures: [], problem: null }
    putUnsent({ ...unsent, text: 'Another secret' })
  })
  expire()
  await login(next)
  expect(screen.getByText(/^Written/).textContent).toBe(`Written: ${text}`)
})
