// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import renderer from '@JoMe92/quickfix-renderer/quickfix_renderer_bg.wasm?url'
import app from '../App?raw'
import { FakePhone, idOf } from '../../shared/library/__tests__/fakePhone'
import type { PhotoSource } from '../../features/workspace/worker/client'
import { ThemeProvider } from '../../shared/theme'

/**
 * Every page of the app on a phone that has no server. Nothing may leave it. This is the wide view, as
 * on a tablet. `withoutServerPhone.test.tsx` does all of it again on a small screen.
 */
const isSmall = window.innerWidth < 1024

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

const stateOf = (id: string) => phone.rows('SELECT state FROM photos WHERE id = ?', id)[0].state

/** Until nothing more happens for a moment. */
async function settled(pause = 60) {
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
/** Nobody has a server here. Only the way to one may name it. */
const namedServer = () => {
  const text = document.body.textContent!.replaceAll('Connect with your server', '')
  return /.{0,60}\b(your|the) server\b.{0,30}/i.exec(text)?.[0]
}

/** An error page would ask nobody either. */
const nothingAsked = () => {
  expect(namedServer()).toBeUndefined()
  expect(screen.queryByRole('alert')).toBeNull()
  expect({ outside, refused }).toEqual({ outside: [], refused: [] })
}

const HERE = [
  '/',
  '/share',
  '/archive',
  `/projects/${PROJECT}`,
  '/library',
  '/this-phone',
  '/nothing-here',
]
const WITH_SERVER = [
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

it('knows every page', () => {
  const pages = [...app.matchAll(/<Route path="([^"]+)"/g)].map(([, path]) => path)
  // An address of before, and all others.
  const known = [...pages.filter((path) => !['/hub', '*'].includes(path)), '/nothing-here']
  const opened = [...HERE, ...WITH_SERVER]
  const isLike = (page: string, path: string) =>
    new RegExp(`^${page.replace(/:\w+/g, '[^/]+')}$`).test(path)
  expect(known.filter((page) => !opened.some((path) => isLike(page, path)))).toEqual([])
})

it.each(HERE)('asks nobody for anything on %s', async (path) => {
  await open(path)
  expect(screen.queryByText('This page needs a server')).toBeNull()
  nothingAsked()
})

it('shows the albums, and which photos Android allows', async () => {
  phone.access = 'none'
  phone.allows = 'selected'
  phone.rules = [{ id: 'first', albums: ['cam'], project: null, title: null }]
  phone.albums = [{ id: 'cam', name: 'Camera', photos: 1, chosen: true, rule: 'first' }]
  await open('/this-phone')
  expect(screen.queryByText('Camera')).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: 'Allow photos…' }))
  expect(await screen.findByText(/only the photos that you have selected/)).toBeInTheDocument()
  phone.allows = 'all'
  fireEvent.click(screen.getByRole('button', { name: 'Select more or allow all…' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Change Camera' }))
  const dialog = await screen.findByRole('dialog', { name: 'Photos of this phone' })
  // Nothing about a backup, which there is not.
  expect(dialog).not.toHaveTextContent(/back|mobile data/i)
  expect(screen.queryByRole('button', { name: 'Remove Camera' })).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add albums' }))
  expect(await screen.findByText('Now in “Phone photos”')).toBeInTheDocument()
  nothingAsked()
})

it('says of no change that it waits, and what was deleted while there was a server', async () => {
  phone.photo({ id: idOf('2222'), state: 'trashed' })
  phone.photo({ id: idOf('3333'), state: 'deleted' })
  await open('/this-phone')
  const { send } = await import('../../shared/api/send')
  const body = JSON.stringify({ asset_ids: [PHOTO], rating: 4 })
  const url = `/v1/projects/${PROJECT}/assets/interactions:apply`
  expect((await send(url, { method: 'POST', body })).ok).toBe(true)
  expect(phone.rows('SELECT kind FROM changes WHERE photo = ?', PHOTO)).toContainEqual({
    kind: 'phone-marks',
  })
  expect(await screen.findByText(/^2 photos were deleted in Arciva while/)).toBeInTheDocument()
  await settled()
  expect(screen.queryByRole('region', { name: 'Changes that wait' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Open the trash' })).toBeNull()
  nothingAsked()
})

it('says what to do if Android does not ask any more', async () => {
  phone.access = phone.allows = 'none'
  await open('/this-phone')
  fireEvent.click(await screen.findByRole('button', { name: 'Allow photos…' }))
  expect(await screen.findByText(/Allow it in the settings of Android/)).toBeInTheDocument()
})

it.each(['/library', `/projects/${PROJECT}`])('copies a memory card from %s', async (path) => {
  let status = {}
  const started: Record<string, unknown>[] = []
  const copied = idOf('cccc')
  phone.withCards((method, options) => {
    if (method === 'choose')
      return {
        tree: 'content://card',
        name: 'DCIM',
        photos: 1,
        bytes: 1,
        freeBytes: 1e9,
        canCopy: true,
      }
    if (method === 'start') {
      started.push(options)
      const project = options.project as string
      phone.photo({ id: copied, rule: 'copies/x' })
      phone.copies = [{ id: 'copies/x', project, title: 'Trip' }]
      status = { name: 'DCIM', copy: true, photos: 1, done: 1, sending: 'a.jpg' }
      setTimeout(() => (status = { ...status, finished: true, sending: null, failed: [] }))
    }
    return status
  })
  await open(path)
  const name =
    path === '/library' ? 'Import photos into the library' : 'Import photos into this project'
  fireEvent.click(screen.getAllByRole('button', { name })[0])
  fireEvent.click(await screen.findByRole('button', { name: /Memory card or drive/ }))
  expect(await screen.findByText(/^The photos are copied to this phone/)).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: /Copy to this phone/ })).toBeNull()
  const title = screen.queryByLabelText(/New project/)
  if (title) fireEvent.change(title, { target: { value: 'Trip' } })
  fireEvent.click(screen.getByRole('button', { name: 'Import 1 photo' }))
  expect(
    await screen.findByText('You can take the card out. The photos are on this phone.', undefined, {
      timeout: 5_000,
    })
  ).toBeInTheDocument()
  expect(started).toMatchObject([{ account: 'this-phone', copy: true }])
  if (!title) expect(started[0].project).toBe(PROJECT)
  await waitFor(() =>
    expect(phone.rows('SELECT project FROM inProjects WHERE photo = ?', copied)).toEqual([
      { project: started[0].project },
    ])
  )
  nothingAsked()
})

it.each([
  ['a project', 'Trip'],
  ['none', 'No project of their own'],
])('keeps a shared photo on the phone, with %s', async (_, choice) => {
  const [saved, broken] = [idOf('cccc'), '2']
  let waiting = [
    { key: '1', name: 'a.jpg', type: 'image/jpeg' },
    { key: broken, name: 'b.xyz', type: 'image/xyz' },
  ]
  const kept: unknown[] = []
  phone.withShared((method, options) => {
    if (method === 'save') {
      if (options.key === broken) throw new Error('This phone does not accept this kind of file.')
      return { volume: 'v', id: 7 }
    }
    if (method === 'add') {
      kept.push(options.files)
      // The user had removed one of them from Arciva before.
      phone.photo({ id: saved, rule: null, state: choice === 'Trip' ? 'removed' : 'here' })
      return { photos: [saved] }
    }
    if (method === 'forget')
      waiting = waiting.filter(({ key }) => !(options.keys as string[]).includes(key))
    return { photos: waiting, failed: 0, hasNew: false }
  })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:', revokeObjectURL() {} }))
  const nowhere = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    String(url).includes('/_phone/shared/') ? new Response('photo') : nowhere(url, init)
  )
  await open('/share')
  // Nothing happens before the user says where they go.
  expect(kept).toEqual([])
  fireEvent.click(await screen.findByRole('button', { name: choice }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/does not accept this kind of file/)
  expect(kept).toEqual([[{ volume: 'v', id: 7 }]])
  expect(stateOf(saved)).toBe('here')
  // What did not work stays, and only that.
  expect(waiting.map(({ key }) => key)).toEqual([broken])
  expect(
    phone.rows(
      'SELECT p.title FROM inProjects i JOIN projects p ON p.id = i.project WHERE photo = ?',
      saved
    )
  ).toEqual([{ title: choice === 'Trip' ? 'Trip' : 'Phone photos' }])
  expect({ outside, refused }).toEqual({ outside: [], refused: [] })
})

it('says that it still works while the library looks at the whole gallery', async () => {
  const saved = idOf('cccc')
  let found = () => {}
  let waiting = [{ key: '1', name: 'a.jpg', type: 'image/jpeg' }]
  phone.withShared((method) => {
    if (method === 'save') return { volume: 'v', id: 7 }
    if (method === 'add')
      return new Promise((resolve) => {
        found = () => {
          phone.photo({ id: saved, rule: null })
          resolve({ photos: [saved] })
        }
      })
    if (method === 'forget') waiting = []
    return { photos: waiting, failed: 0, hasNew: false }
  })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:', revokeObjectURL() {} }))
  const nowhere = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    String(url).includes('/_phone/shared/') ? new Response('photo') : nowhere(url, init)
  )
  await open('/share')
  fireEvent.click(await screen.findByRole('button', { name: 'Trip' }))
  const name = 'Adding the photos to your library…'
  expect(await screen.findByRole('progressbar', { name })).toBeInTheDocument()
  // Only if it takes longer.
  expect(screen.queryByText(/^They are saved on this phone/)).toBeNull()
  await screen.findByText(/^They are saved on this phone/, undefined, { timeout: 5_000 })
  // Nothing says "1 of 1", as if it were done.
  expect(screen.queryByText('1 of 1')).toBeNull()
  expect(waiting).toHaveLength(1)
  found()
  await waitFor(() => expect(window.location.pathname).toBe(`/projects/${PROJECT}`))
  expect(waiting).toEqual([])
  expect({ outside, refused }).toEqual({ outside: [], refused: [] })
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

it('says that it still reads the gallery, and not only that there are no photos', async () => {
  phone.remove()
  phone = new FakePhone('')
  let done = () => {}
  phone.reading = new Promise((resolve) => (done = resolve))
  await open('/library', { empty: true })
  expect(await screen.findByText(/^Arciva is still reading the gallery/)).toBeInTheDocument()
  done()
  await waitFor(() => expect(screen.queryByText(/still reading the gallery/)).toBeNull())
  expect(screen.getByText('No photos yet')).toBeInTheDocument()
  nothingAsked()
})

it('says that it reads the gallery as soon as Android shows the photos', async () => {
  phone.remove()
  phone = new FakePhone('')
  phone.access = 'none'
  await open('/library', { empty: true })
  const button = await screen.findByRole('button', { name: 'Allow photos…' })
  let done = () => {}
  phone.reading = phone.counting = new Promise((resolve) => (done = resolve))
  fireEvent.click(button)
  expect(await screen.findByText(/^Arciva is still reading the gallery/)).toBeInTheDocument()
  expect(screen.queryByText(/may not see the photos/)).toBeNull()
  done()
  await waitFor(() => expect(screen.queryByText(/still reading the gallery/)).toBeNull())
  nothingAsked()
})

it('offers gallery access and a way back to Cloud on the empty phone', async () => {
  phone.db.exec('DELETE FROM photos')
  phone.withServerSwitch()
  phone.access = 'none'
  const { phoneLibraryState } = await import('../../shared/native')
  await phoneLibraryState()
  try {
    await open('/', { empty: true })
    expect(screen.getByRole('button', { name: 'Phone', pressed: true })).toBeInTheDocument()
    const allow = await screen.findByRole('button', { name: 'Allow photos…' })
    expect(allow).toHaveClass('btn--primary')
    let counted = () => {}
    phone.counting = new Promise((resolve) => (counted = resolve))
    fireEvent.click(allow)
    await waitFor(() => expect(phone.access).toBe('all'))
    expect(await screen.findByRole('link', { name: 'Choose albums' })).toHaveAttribute(
      'href',
      '/this-phone'
    )
    counted()
    fireEvent.click(screen.getByRole('link', { name: 'Albums' }))
    await screen.findByText(/Choosing albums here does not turn on backup/)
    fireEvent.click(await screen.findByRole('button', { name: 'Cloud', pressed: false }))
    await waitFor(() => expect(phone.switches).toEqual([false]))
    nothingAsked()
  } finally {
    phone.alone = false
    await phoneLibraryState()
  }
})

it('offers no search in the filters of a project, because only a server can search', async () => {
  await open(`/projects/${PROJECT}`)
  fireEvent.click((await screen.findAllByRole('button', { name: /^Filters/ }))[0])
  expect(await screen.findByText('Rating')).toBeInTheDocument()
  expect(screen.queryByRole('searchbox')).toBeNull()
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
    ...(isSmall ? ['Settings'] : []),
    'User guide',
  ])
  for (const name of [/import/i, /assistant/i, /more ways/i])
    expect(screen.queryByRole('button', { name })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Trash' })).toBeNull()
  expect(screen.queryByRole('searchbox', { name: 'Search photos' })).toBeNull()
  const places = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link')
  expect(places.map((link) => link.textContent)).toEqual(['Projects', 'Library', 'Archive'])
  if (isSmall) {
    for (const link of places) expect(link).toHaveClass('bar-word', 'bar-word--few')
  }
  // The pages below a place, of which only the first one is left.
  for (const name of ['Projects', 'Library'])
    expect(screen.queryByRole('navigation', { name })).toBeNull()
  fireEvent.contextMenu(document.querySelector('main')!)
  const general = within(await screen.findByRole('menu', { name: 'Page' }))
  expect(general.getByRole('menuitem', { name: /Archive/ })).toBeInTheDocument()
  expect(general.queryByRole('menuitem', { name: 'Color profiles' })).toBeNull()
})

it('has only settings of the phone', async () => {
  await open('/')
  if (isSmall) fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(await screen.findByRole(isSmall ? 'menuitem' : 'button', { name: 'Settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Settings' })
  await settled()
  const titles = within(dialog)
    .getAllByRole('heading')
    .map((title) => title.textContent)
  expect(titles).toEqual([
    'Appearance',
    'Around an open photo',
    ...(isSmall ? ['Thumbnails'] : []),
    'Language',
    'RAW and JPEG',
    'Connect with your server',
  ])
  nothingAsked()
})

it('opens a photo of the library and of a project, and the filters', async () => {
  await open('/library')
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
  await settled()
  expect(screen.queryByRole('button', { name: 'Save as album…' })).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: /^1111\.jpg/ }))
  await settled()
  expect(screen.queryByRole('button', { name: /trash|export|turn/i })).toBeNull()
  nothingAsked()
  cleanup()
  await open(`/projects/${PROJECT}`)
  expect(screen.queryByText('Collages, books and films')).toBeNull()
  fireEvent.doubleClick((await screen.findAllByRole('button', { name: /1111\.jpg/ }))[0])
  await settled()
  nothingAsked()
})

it('knows screenshots by their album, and no other kind', async () => {
  phone.photo({ id: idOf('2222'), kind: 'screenshot' })
  await open('/library')
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
  const kind = await screen.findByRole('combobox', { name: 'Kind' })
  expect(
    within(kind)
      .getAllByRole('option')
      .map((option) => option.textContent)
  ).toEqual(['All kinds of photos', 'Without screenshots', 'Only screenshots'])
  const shown = () => screen.queryAllByRole('button', { name: /^\d{4}\.jpg/ }).length
  await waitFor(() => expect(shown()).toBe(2))
  fireEvent.change(kind, { target: { value: 'phone:screenshot' } })
  await waitFor(() => expect(shown()).toBe(1))
  expect(screen.getByRole('button', { name: /^2222\.jpg/ })).toBeInTheDocument()
  nothingAsked()
})

it('reminds of a file at the first stars, and saves and reads it', async () => {
  await open('/library')
  expect(screen.queryByText(/^Your stars and edits are only/)).toBeNull()
  cleanup()
  phone.db.exec(`UPDATE photos SET sha256 = '${'a'.repeat(64)}'`)
  phone.db.exec(`UPDATE inProjects SET rating = 4, updatedAt = 5`)
  await open('/library', { empty: true })
  const note = (await screen.findByText(/^Your stars and edits are only/)).closest('div')!
  expect(note).toBeInTheDocument()
  // Whoever goes back has saved nothing, and is still reminded.
  phone.savesFiles = false
  fireEvent.click(screen.getByRole('button', { name: 'Save as a file…' }))
  await waitFor(() => expect(phone.file?.text).toMatch(/\}$/))
  await settled()
  expect(phone.rows("SELECT * FROM facts WHERE name LIKE 'edits.%'")).toEqual([])
  phone.savesFiles = true
  fireEvent.click(screen.getByRole('button', { name: 'Save as a file…' }))
  await waitFor(() => expect(screen.queryByText(/^Your stars and edits are only/)).toBeNull())
  expect(phone.file!.name).toMatch(/^Arciva edits \d{4}-\d\d-\d\d\.json$/)
  const { text } = phone.file!
  cleanup()

  phone.db.exec('UPDATE inProjects SET rating = NULL')
  await open('/this-phone', { empty: true })
  const card = await screen.findByRole('region', { name: 'Projects, stars and edits as a file' })
  expect(card).toHaveTextContent(/Last saved on/)
  const input = card.querySelector('input')!
  // The browser of the tests cannot read files.
  const fileOf = (content: string) =>
    Object.assign(new File([content], 'x.json'), { text: () => Promise.resolve(content) })
  fireEvent.change(input, { target: { files: [fileOf('x')] } })
  expect(await within(card).findByRole('alert')).toHaveTextContent(/Nothing was changed/)
  fireEvent.change(input, { target: { files: [fileOf(text)] } })
  expect(await within(card).findByRole('status')).toHaveTextContent('The file has 1 photo.')
  expect(phone.rows('SELECT rating FROM inProjects')).toEqual([{ rating: 4 }])
})

it('deletes a project after its name, and keeps the photos', async () => {
  await open('/')
  fireEvent.contextMenu(await screen.findByTestId(`project-card-open-${PROJECT}`), { button: 2 })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete project…' }))
  const dialog = await screen.findByRole('dialog', { name: /^Delete project/ })
  expect(dialog).toHaveTextContent('The photos stay in Arciva and in the gallery.')
  // There is no trash of Arciva.
  expect(within(dialog).queryByRole('radio')).toBeNull()
  const remove = within(dialog).getByRole('button', { name: 'Delete project' })
  expect(remove).toBeDisabled()
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Trip' } })
  fireEvent.click(remove)
  await waitFor(() =>
    expect(phone.rows('SELECT * FROM projects WHERE title = ?', 'Trip')).toEqual([])
  )
  expect(stateOf(PHOTO)).toBe('here')
  nothingAsked()
})

it('removes a photo from Arciva, and brings it back with its stars', async () => {
  await open('/library')
  phone.db.exec(`UPDATE inProjects SET rating = 4`)
  fireEvent.click(await screen.findByRole('button', { name: /^1111\.jpg/ }))
  fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Delete' })
  const dialog = await screen.findByRole('dialog', { name: /^Remove photos/ })
  expect(stateOf(PHOTO)).toBe('here')
  // Nothing leaves the phone by itself, and this phone has no trash.
  expect(within(dialog).getByRole('radio', { name: /^Only from Arciva/ })).toBeChecked()
  expect(within(dialog).getByRole('radio', { name: /^Also from this phone/ })).toBeDisabled()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(stateOf(PHOTO)).toBe('removed'))
  await waitFor(() => expect(screen.queryByRole('button', { name: /^1111\.jpg/ })).toBeNull())
  cleanup()

  await open('/this-phone', { empty: true })
  const card = await screen.findByRole('region', { name: 'Removed from Arciva' })
  fireEvent.click(within(card).getByRole('button', { name: 'Bring back…' }))
  const back = screen.getByRole('dialog', { name: /^Bring photos back/ })
  expect(within(back).getByRole('button', { name: 'Bring back' })).toBeDisabled()
  fireEvent.click(within(back).getByRole('button', { name: /^1111\.jpg/ }))
  fireEvent.click(within(back).getByRole('button', { name: 'Bring back 1 photo' }))
  await waitFor(() => expect(stateOf(PHOTO)).toBe('here'))
  expect(phone.rows('SELECT rating FROM inProjects')).toEqual([{ rating: 4 }])
  await waitFor(() => expect(card).not.toBeInTheDocument())
  nothingAsked()
})

it('deletes a photo from the phone only if the user chooses it and agrees', async () => {
  const asked: string[][] = []
  const answers = [
    { photos: [], kept: 0, cancelled: true },
    { photos: [], kept: 1, cancelled: false },
    { photos: [PHOTO], kept: 0, cancelled: false },
  ]
  phone.trash = (ids) => {
    asked.push(ids)
    return answers[asked.length - 1]
  }
  await open('/library')
  fireEvent.click(await screen.findByRole('button', { name: /^1111\.jpg/ }), { ctrlKey: true })
  fireEvent.keyDown(document.body, { key: 'Delete' })
  const dialog = await screen.findByRole('dialog', { name: /^Remove photos/ })
  const phoneToo = within(dialog).getByRole('radio', { name: /^Also from this phone/ })
  await waitFor(() => expect(phoneToo).toBeEnabled())
  fireEvent.click(phoneToo)
  expect(dialog).toHaveTextContent('This may be the only copy')
  const remove = within(dialog).getByRole('button', { name: 'Delete from this phone…' })
  expect(asked).toEqual([])
  fireEvent.click(remove)
  await waitFor(() => expect(asked).toEqual([[PHOTO]]))
  await waitFor(() => expect(remove).toBeEnabled())
  expect(within(dialog).queryByRole('alert')).toBeNull()
  fireEvent.click(remove)
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(/^1 photo stays/)
  expect(stateOf(PHOTO)).toBe('here')
  fireEvent.click(remove)
  expect(await screen.findByText('1 photo is in the trash of this phone.')).toBeInTheDocument()
  expect(dialog).not.toBeInTheDocument()
  expect(stateOf(PHOTO)).toBe('gone')
  nothingAsked()
})

it('keeps the photos that Android has not deleted', async () => {
  const OTHER = idOf('2222')
  phone.photo({ id: OTHER })
  phone.trash = () => ({ photos: [PHOTO], kept: 1, cancelled: false })
  await open('/library')
  for (const name of [/^1111\.jpg/, /^2222\.jpg/])
    fireEvent.click(await screen.findByRole('button', { name }), { ctrlKey: true })
  fireEvent.keyDown(document.body, { key: 'Delete' })
  const dialog = await screen.findByRole('dialog', { name: /^Remove photos/ })
  const phoneToo = within(dialog).getByRole('radio', { name: /^Also from this phone/ })
  await waitFor(() => expect(phoneToo).toBeEnabled())
  fireEvent.click(phoneToo)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete from this phone…' }))
  expect(
    await screen.findByText(/^1 photo is in the trash of this phone\. 1 photo stays/)
  ).toBeInTheDocument()
  expect([stateOf(PHOTO), stateOf(OTHER)]).toEqual(['gone', 'here'])
  expect(await screen.findByRole('button', { name: /^2222\.jpg/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^1111\.jpg/ })).toBeNull()
  nothingAsked()
})

it('says before Android 11 why photos cannot be deleted', async () => {
  await open('/library')
  fireEvent.click(await screen.findByRole('button', { name: /^1111\.jpg/ }), { ctrlKey: true })
  fireEvent.keyDown(document.body, { key: 'Delete' })
  const dialog = await screen.findByRole('dialog', { name: /^Remove photos/ })
  await within(dialog).findByText(
    'Only from Android 11, because older versions have no trash. Delete them in the gallery app instead.'
  )
  expect(within(dialog).getByRole('radio', { name: /^Also from this phone/ })).toBeDisabled()
  nothingAsked()
})

async function openPhoto() {
  await open(`/projects/${PROJECT}`)
  const tile = await screen.findByRole('button', { name: /^Open 1111\.jpg/ })
  if (isSmall) fireEvent.click(tile)
  else fireEvent.doubleClick(tile)
  await settled()
}

it('opens the social media image from the photo without a server', async () => {
  await openPhoto()
  const name = isSmall ? 'More actions' : 'Share and print'
  fireEvent.click(screen.getByRole('button', { name }))
  if (isSmall) fireEvent.click(screen.getByRole('tab', { name: 'Share' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Social media image…' }))
  const dialog = await screen.findByRole('dialog', { name: 'Social media image' })
  // The fake phone has the record but no image bytes. A missing file must stay a local error.
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Could not load the photo. Close this window and try again.'
  )
  expect(namedServer()).toBeUndefined()
  expect({ outside, refused }).toEqual({ outside: [], refused: [] })
})

it('duplicates a layer after returning to Layers without a server', async () => {
  await openPhoto()
  const layers = () => {
    if (isSmall) fireEvent.click(screen.getByRole('tab', { name: /^Layers/ }))
  }
  if (isSmall) {
    const nav = within(screen.getByRole('navigation', { name: 'Workspace' }))
    fireEvent.click(nav.getByRole('button', { name: 'Edit' }))
  } else fireEvent.click(screen.getByRole('tab', { name: 'Edit' }))
  layers()
  fireEvent.click(await screen.findByRole('button', { name: 'New layer' }))
  const choose = within(screen.getByRole('dialog', { name: 'What do you want to edit?' }))
  fireEvent.click(choose.getByRole('button', { name: /^Whole photo/ }))
  // A new layer opens Light. The general walk presses a tab only once.
  layers()
  fireEvent.click(await screen.findByRole('button', { name: 'Actions for Whole photo' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate layer' }))
  await settled()
  if (isSmall && !screen.queryByRole('button', { name: 'Actions for Whole photo' })) layers()
  expect(screen.getAllByRole('button', { name: /^Actions for Whole photo/ })).toHaveLength(2)
  nothingAsked()
})

it('keeps a rating on the phone, and asks nobody about the login', async () => {
  await openPhoto()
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
  const { fillGap, prepareFilling, prepareFinding } =
    await import('../../features/workspace/models/objectModels')
  const { startLibrary, openLibrary } = await import('../../shared/library')
  startLibrary()
  await openLibrary('this-phone')
  // Otherwise the device could not do it anyway.
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { gpu: {} }))
  const image = { data: new Uint8ClampedArray(4), width: 1, height: 1 } as ImageData
  const { signal } = new AbortController()
  // The tool is only opened.
  await prepareFilling(signal)
  await prepareFinding({ assetId: PHOTO, url: 'photo' } as PhotoSource, signal)
  nothingAsked()
  await fillGap(image, () => {}, signal).catch(() => undefined)
  expect(outside).toEqual([])
})

/**
 * Everything that can be pressed or filled in now, by its name. The ones of a kind do the same, and
 * so do all fields for a number.
 */
function pressable() {
  const found = new Map<string, HTMLElement>()
  const all = document.querySelectorAll<HTMLElement>(
    'button, summary, input:not([type=file], [type=range]), textarea, select, ' +
      '[role=menuitem], [role=tab], [role=switch], [role=option]'
  )
  for (const element of all) {
    if (element.matches(':disabled, [aria-disabled=true]')) continue
    const place = element.closest('[role=dialog], [role=menu], header, nav, aside, main')
    const label = (element as HTMLInputElement).labels?.[0]?.textContent
    const name = element.getAttribute('aria-label') ?? label ?? element.textContent ?? ''
    if (name.endsWith('enter a number')) continue
    // A copy has its own menu with a new name. Duplicate once, and still try
    // the other actions on every layer, including the new copy.
    const menu = place?.getAttribute('aria-label') ?? place?.tagName ?? ''
    const key = name === 'Duplicate layer' ? 'Layer > Duplicate layer' : `${menu} > ${name.trim()}`
    if (!found.has(key)) found.set(key, element)
  }
  return found
}

/** Presses it, fills in a text and sends it, or chooses the next option. */
async function press(element: HTMLElement) {
  if (element instanceof HTMLSelectElement)
    fireEvent.change(element, { target: { value: element.options[1]?.value ?? '' } })
  else if (element.matches('textarea, input:not([type=checkbox], [type=radio], [type=color])')) {
    const type = element.getAttribute('type') ?? 'text'
    const value = { date: '2026-06-01', number: '1' }[type] ?? 'Some text'
    fireEvent.change(element, { target: { value } })
    fireEvent.keyDown(element, { key: 'Enter' })
  } else fireEvent.click(element)
  await settled(20)
}

/** Whoever asks for a file gets one. */
function chooseFiles() {
  const click = HTMLElement.prototype.click
  vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
    if (!(this instanceof HTMLInputElement) || this.type !== 'file') return click.call(this)
    const [kind = '.jpg'] = this.accept.split(',').filter((one) => one.startsWith('.'))
    const file = new File(['LUT_3D_SIZE 2'], `file${kind}`, { type: 'image/jpeg' })
    fireEvent.change(this, { target: { files: [file] } })
  })
}

const isWithServer = (href: string) =>
  WITH_SERVER.some((page) => new URL(href).pathname.startsWith(page.replace(/^(\/[^/]+).*/, '$1')))

type Search = { ways?: string[][]; pressed: Set<string>; problems: Set<string> }

/**
 * Collects what leads to a server, as "what was pressed: what it wanted". Begins after pressing
 * `first`. Stops after `most` presses, and goes on from there with the same `search`.
 */
async function pressEverything(path: string, first: string[], search: Search, most: number) {
  const { problems, pressed } = search
  const look = (after: string) => {
    for (const wish of [...outside.splice(0), ...refused.splice(0)])
      problems.add(`${after}: ${wish}`)
    for (const link of document.querySelectorAll('a'))
      if (isWithServer(link.href)) problems.add(`${after}: a link to ${link.pathname}`)
    if (screen.queryByText('This page needs a server')) problems.add(`${after}: the page`)
    const named = namedServer()
    if (named) problems.add(`${after}: ${named}`)
    // PageBoundary replaces the main area on failure. Checking that area directly avoids
    // computing the accessible name of every editor button after every action.
    if (document.querySelector('main[role="alert"]')) problems.add(`${after}: an error`)
  }
  const start = async (way: string[]) => {
    cleanup()
    phone.remove()
    localStorage.clear()
    phone = new FakePhone('')
    phone.photo({ id: PHOTO })
    phone.photo({ id: idOf('2222'), state: 'removed' })
    await open(path)
    look('at the start')
    for (const key of [...first, ...way]) {
      const step = pressable().get(key)
      if (step) await press(step)
    }
  }
  chooseFiles()
  if (!search.ways) {
    await start([])
    look(first.join(' → '))
    // The newest first: what a menu has just shown is still there.
    search.ways = [...pressable().keys()].map((key) => [key])
  }
  const { ways } = search
  const end = pressed.size + most
  while (ways.length && pressed.size < end) {
    const way = ways.pop()!
    const last = way.at(-1)!
    if (pressed.has(last)) continue
    if (window.location.pathname !== path || !pressable().has(last)) await start(way.slice(0, -1))
    pressed.add(last)
    const before = pressable()
    const element = before.get(last)
    // It was only there for a moment, such as the button of a notice.
    if (!element) continue
    await press(element)
    look(way.join(' → '))
    // Another page has its own turn.
    if (window.location.pathname === path)
      for (const key of pressable().keys()) if (!before.has(key)) ways.push([...way, key])
  }
}

const PLACES: [path: string, first: string[], among: string[]][] = [
  ['/', [], ['New project > Create project', 'Actions for Trip > Project settings']],
  ['/archive', [], ['HEADER > More actions']],
  [
    '/library',
    [],
    [
      'Add to project > Create',
      isSmall ? 'More actions > Settings' : 'HEADER > Settings',
      'Remove photos > Remove',
    ],
  ],
  [
    '/this-phone',
    [],
    [
      'MAIN > Add albums',
      'MAIN > Bring back…',
      'Bring photos back > Select all',
      'MAIN > Read a file…',
    ],
  ],
  [
    `/projects/${PROJECT}`,
    isSmall
      ? ['MAIN > Open 1111.jpg, only on this phone', 'Workspace > Edit']
      : ['HEADER > Detail', 'HEADER > Edit'],
    [
      'Export 1 photo > Export as JPEG',
      'Photo panel > Retouch',
      'Photo panel > Heal',
      isSmall ? 'Photo panel > New layer' : 'Layer > Duplicate layer',
    ],
  ],
]
/**
 * The page of a project has far more to press than the others. Most of it is behind one button, so
 * each part goes on where the one before has stopped. As one test it was close to the time limit.
 */
const PART = 100
const PARTS = PLACES.flatMap(([path, first]) => {
  const parts = path.startsWith('/projects/') ? 10 : 2
  return Array.from({ length: parts }, (_, at) => [path, at + 1, parts, first] as const)
})
const searches = new Map<string, Search>()
it.each(PARTS)(
  'has nothing on %s that asks a server when it is pressed, part %i of %i',
  async (path, part, _parts, first) => {
    const search = searches.get(path) ?? { pressed: new Set(), problems: new Set() }
    searches.set(path, search)
    // Alone, a part would have nothing to go on with.
    expect(part === 1 || search.ways).toBeTruthy()
    await pressEverything(path, first, search, PART)
    expect([...search.problems]).toEqual([])
  },
  900_000
)

// Needs all parts. Otherwise they have not seen much, and say nothing.
it.each(PLACES)('has pressed everything on %s', (path, _first, among) => {
  const search = searches.get(path)
  // If something is left, the page needs more parts.
  expect(search?.ways).toEqual([])
  expect([...(search?.pressed ?? [])]).toEqual(expect.arrayContaining(among))
})
