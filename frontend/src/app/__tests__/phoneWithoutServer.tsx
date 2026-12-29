import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vitest'
import renderer from '@JoMe92/quickfix-renderer/quickfix_renderer_bg.wasm?url'
import { FakePhone, idOf } from '../../shared/library/__tests__/fakePhone'
import { ThemeProvider } from '../../shared/theme'

/**
 * The app on a phone that has no server, for the tests beside this file. Each of them needs the
 * address of the first line of `withoutServer.test.tsx`.
 */

export const isSmall = window.innerWidth < 1024
export const outside: string[] = []
export const refused: string[] = []
vi.mock('../../shared/api/send', async (original) => {
  const real = await original<typeof import('../../shared/api/send')>()
  return {
    ...real,
    send: async (url: string, init?: RequestInit) => {
      const answer = await real.send(url, init)
      if (answer.status === 501) refused.push(`${init?.method ?? 'GET'} ${url}`)
      return answer
    },
  }
})

export let phone: FakePhone
export const [PROJECT, PHOTO] = [idOf('aaaa'), idOf('1111')]

// The largest page. Its code takes longer than a test waits for something to appear.
beforeAll(async () => void (await import('../../features/workspace')), 240_000)
beforeEach(() => {
  Element.prototype.scrollTo = Element.prototype.scrollIntoView = () => {}
  localStorage.clear()
  outside.length = refused.length = 0
  phone = new FakePhone('')
  phone.photo({ id: PHOTO })
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    // The app itself answers these, also without a server. The renderer is one of its own files.
    const { pathname } = new URL(String(input), window.location.href)
    if (!pathname.startsWith('/_phone/') && String(input) !== renderer) outside.push(String(input))
    return Promise.reject(new TypeError('No request may leave the phone'))
  })
  // The worker for the models loads them past everything else.
  for (const name of ['XMLHttpRequest', 'EventSource', 'WebSocket', 'Worker'])
    vi.stubGlobal(
      name,
      class {
        constructor(url?: string | URL) {
          // The one for the pictures of the workspace only gets what the page has.
          if (name === 'Worker' && !String(url).includes('modelWorker')) return
          outside.push(`${name} ${url ?? ''}`)
        }
      }
    )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  phone.remove()
})

export const stateOf = (id: string) =>
  phone.rows('SELECT state FROM photos WHERE id = ?', id)[0].state

/** Until nothing more happens for a moment. */
export async function settled(pause = 60) {
  for (let quiet = 0; quiet < 5; quiet++)
    await act(() => new Promise((go) => setTimeout(go, pause)))
}

async function addProject() {
  const { send } = await import('../../shared/api/send')
  const made = await send('/v1/projects', {
    method: 'POST',
    body: JSON.stringify({ id: PROJECT, title: 'Trip' }),
  })
  expect(made.status).toBe(201)
  const linked = await send(`/v1/projects/${PROJECT}/assets:link`, {
    method: 'POST',
    body: JSON.stringify({ asset_ids: [PHOTO] }),
  })
  expect(linked.ok).toBe(true)
}

export async function open(path: string, { empty = false, pause = 60 } = {}) {
  window.history.replaceState(null, '', path)
  const { startLibrary, openLibrary } = await import('../../shared/library')
  startLibrary()
  await openLibrary('this-phone')
  if (!empty) await addProject()
  const { default: App } = await import('../App')
  render(
    <ThemeProvider>
      <App />
    </ThemeProvider>
  )
  await waitFor(() => expect(document.querySelector('header')).toBeTruthy())
  await settled(pause)
}
/** Nobody has a server here. Only the way to one may name it. */
export const namedServer = () => {
  const text = document.body.textContent!.replaceAll('Connect with your server', '')
  return /.{0,60}\b(your|the) server\b.{0,30}/i.exec(text)?.[0]
}

/** An error page would ask nobody either. */
export const nothingAsked = () => {
  expect(namedServer()).toBeUndefined()
  expect(screen.queryByRole('alert')).toBeNull()
  expect({ outside, refused }).toEqual({ outside: [], refused: [] })
}

export const HERE = [
  '/',
  '/share',
  '/archive',
  `/projects/${PROJECT}`,
  '/library',
  '/this-phone',
  '/nothing-here',
]
export const WITH_SERVER = [
  '/trash',
  '/similar',
  '/sort-out',
  '/people',
  `/people/${PROJECT}`,
  `/where-else/${PHOTO}`,
  '/map',
  '/switch',
  '/devices',
  '/galleries',
  `/galleries/${PROJECT}`,
  '/creations',
  `/creations/${PROJECT}`,
  '/color-profiles',
  `/color-profiles/film/${PROJECT}`,
]

/** A phone with other photos, or none. */
export const nextPhone = () => {
  phone.remove()
  phone = new FakePhone('')
}
