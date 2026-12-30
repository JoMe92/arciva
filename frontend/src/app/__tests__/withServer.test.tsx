import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { type ReactElement } from 'react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { showFirstPage } from '../firstPage'
import { FakePhone } from '../../shared/library/__tests__/fakePhone'
import { ThemeProvider } from '../../shared/theme'

/** Who has a server notices nothing of the phone that has none. */

let phone: FakePhone
// Its code takes longer than a test waits for something to appear.
beforeAll(async () => void (await import('../../pages/Library')), 240_000)
beforeEach(() => {
  phone = new FakePhone('server me')
  phone.alone = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input), 'http://localhost')
      if (pathname === '/auth/me')
        return Response.json({ id: 'me', email: 'me@example.com', is_owner: true })
      if (pathname === '/v1/image-hub/assets')
        return Response.json({
          assets: [{ asset_id: 'one', original_filename: 'one.jpg', type: 'JPEG', projects: [] }],
          total: 1,
          next_cursor: null,
          buckets: [],
        })
      return new Response('{}', { status: 404 })
    })
  )
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  phone.remove()
})

it('keeps the existing cloud controls when the app lacks the switch', async () => {
  window.history.replaceState(null, '', '/library')
  // At once, without a question to the app.
  let page: ReactElement | undefined
  showFirstPage((first) => (page = first))
  render(<ThemeProvider>{page}</ThemeProvider>)
  const pages = await screen.findByRole('navigation', { name: 'Library' })
  expect(within(pages).getAllByRole('link')).toHaveLength(6)
  const places = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link')
  expect(places.map((link) => link.textContent)).toContain('Color profiles')
  expect(await screen.findByRole('searchbox', { name: 'Search photos' })).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Import photos into the library' })
  ).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Folders' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  expect(await screen.findByRole('menuitem', { name: /Log out/ })).toBeInTheDocument()
  expect(phone.askedAlone).toBe(0)
})

it('can leave the cloud while the first login check is still waiting', async () => {
  phone.withServerSwitch()
  vi.stubGlobal('fetch', () => new Promise(() => {}))
  showFirstPage((page) => render(<ThemeProvider>{page}</ThemeProvider>))
  fireEvent.click(await screen.findByRole('button', { name: 'Open phone photos' }))
  await waitFor(() => expect(phone.switches).toEqual([true]))
})
