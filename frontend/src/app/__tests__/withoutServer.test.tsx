// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from '../../shared/library/__tests__/fakePhone'
import { ThemeProvider } from '../../shared/theme'

/** Every page of the app on a phone that has no server. Nothing may leave it. */

const outside: string[] = []
const refused: string[] = []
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

let phone: FakePhone
const [PROJECT, PHOTO] = [idOf('aaaa'), idOf('1111')]

// The largest page. Its code takes longer than a test waits for something to appear.
beforeAll(async () => void (await import('../../features/workspace')), 240_000)
beforeEach(() => {
  Element.prototype.scrollTo = () => {}
  localStorage.clear()
  outside.length = refused.length = 0
  phone = new FakePhone('')
  phone.photo({ id: PHOTO })
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    outside.push(String(input))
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
  vi.unstubAllGlobals()
  phone.remove()
})

/** Until nothing more happens for a moment. */
async function settled() {
  for (let quiet = 0; quiet < 5; quiet++) await act(() => new Promise((go) => setTimeout(go, 60)))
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

async function open(path: string, { empty = false } = {}) {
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
  await settled()
}
/** An error page would ask nobody either. */
const nothingAsked = () => {
  expect(screen.queryByRole('alert')).toBeNull()
  expect({ outside, refused }).toEqual({ outside: [], refused: [] })
}

const HERE = ['/', '/archive', `/projects/${PROJECT}`, '/library', '/this-phone', '/nothing-here']
const WITH_SERVER = [
  '/share',
  '/trash',
  '/similar',
  '/sort-out',
  '/people',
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

it.each(HERE)('asks nobody for anything on %s', async (path) => {
  await open(path)
  expect(screen.queryByText('This page needs a server')).toBeNull()
  nothingAsked()
})

it('begins on the start page, and not with the welcome of a new account', async () => {
  // No photos either, as on a new phone.
  phone.remove()
  phone = new FakePhone('')
  await open('/', { empty: true })
  expect(window.location.pathname).toBe('/')
  expect(screen.getByText('No projects yet')).toBeInTheDocument()
  nothingAsked()
})

it.each(WITH_SERVER)('says that %s needs a server', async (path) => {
  await open(path)
  expect(screen.getByText('This page needs a server')).toBeInTheDocument()
  nothingAsked()
})

/** All that a menu offers. */
async function offered(button: HTMLElement) {
  fireEvent.click(button)
  const menu = await screen.findByRole('menu')
  const items = within(menu)
    .getAllByRole('menuitem')
    .map((item) => item.textContent)
  fireEvent.keyDown(menu, { key: 'Escape' })
  return items
}

it.each(['/', '/library'])('offers nothing in the menu of %s that needs a server', async (path) => {
  await open(path)
  expect(await offered(screen.getByRole('button', { name: 'More actions' }))).toEqual([
    'This phone',
    'User guide',
  ])
  for (const name of [/import/i, /assistant/i, /more ways/i])
    expect(screen.queryByRole('button', { name })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Trash' })).toBeNull()
  expect(screen.queryByRole('searchbox', { name: 'Search photos' })).toBeNull()
})

it('has only settings of the phone', async () => {
  await open('/')
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Settings' })
  await settled()
  const titles = within(dialog)
    .getAllByRole('heading')
    .map((title) => title.textContent)
  expect(titles).toEqual(['Appearance', 'Around an open photo', 'Language', 'RAW and JPEG'])
  nothingAsked()
})

it('opens a photo of the library and of a project, and the filters', async () => {
  await open('/library')
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
  await settled()
  fireEvent.click(await screen.findByRole('button', { name: /^1111\.jpg/ }))
  await settled()
  expect(screen.queryByRole('button', { name: /trash|export|turn/i })).toBeNull()
  nothingAsked()
  cleanup()
  await open(`/projects/${PROJECT}`)
  fireEvent.doubleClick((await screen.findAllByRole('button', { name: /1111\.jpg/ }))[0])
  await settled()
  nothingAsked()
})

it('keeps a rating on the phone, and asks nobody about the login', async () => {
  await open(`/projects/${PROJECT}`)
  fireEvent.doubleClick((await screen.findAllByRole('button', { name: /1111\.jpg/ }))[0])
  await settled()
  fireEvent.keyDown(document.body, { key: '4' })
  await waitFor(() =>
    expect(phone.rows('SELECT rating FROM inProjects WHERE photo = ?', PHOTO)).toEqual([
      { rating: 4 },
    ])
  )
  await settled()
  nothingAsked()
})

it('does not load the models of the tools for objects', async () => {
  const { fillGap } = await import('../../features/workspace/models/objectModels')
  const { startLibrary, openLibrary } = await import('../../shared/library')
  startLibrary()
  await openLibrary('this-phone')
  // Otherwise the device could not do it anyway.
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { gpu: {} }))
  const image = { data: new Uint8ClampedArray(4), width: 1, height: 1 } as ImageData
  await fillGap(image, () => {}).catch(() => undefined)
  expect(outside).toEqual([])
})
