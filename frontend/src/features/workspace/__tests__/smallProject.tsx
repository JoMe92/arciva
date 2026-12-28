import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi } from 'vitest'
import ProjectWorkspace from '../ProjectWorkspace'
import { ThemeProvider } from '../../../shared/theme'

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

/** A photo of the project, as the server sends it. */
export const file = (name: string, quickFix?: object) => ({
  id: name,
  status: 'READY',
  original_filename: `${name}.jpg`,
  taken_at: '2024-05-01T10:00:00',
  metadata_warnings: [],
  rating: 0,
  color_label: 'None',
  picked: false,
  rejected: false,
  is_preview: false,
  width: 3000,
  height: 2000,
  metadata_state: quickFix ? { edits: { quick_fix: quickFix } } : null,
})

/** Shows a whole project with these photos, with a server that only knows its list. */
export async function openSmallProject(
  photos: ReturnType<typeof file>[],
  {
    phone = false,
    found = new RegExp(`of ${photos.length}\\b|^${photos.length} photos`),
    answer,
  }: {
    phone?: boolean
    /** What says that the photos are here. */
    found?: RegExp
    /** What the server knows besides the list. */
    answer?: (pathname: string, init?: RequestInit) => unknown
  } = {}
) {
  localStorage.clear()
  sessionStorage.clear()
  Object.assign(window, { innerWidth: phone ? 390 : 1440, innerHeight: 844 })
  // The strip of photos is moved with it, which jsdom does not know.
  Element.prototype.scrollTo ??= () => {}
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname } = new URL(String(input), 'http://localhost')
      const more = await answer?.(pathname, init)
      if (more) return json(more)
      if (pathname.endsWith('/projects/p/assets')) return json(photos)
      if (pathname.endsWith('/projects/p'))
        return json({ id: 'p', title: 'Norway', asset_count: photos.length })
      return new Response('{}', { status: 404 })
    })
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/projects/p']}>
          <Routes>
            <Route path="/projects/:id" element={<ProjectWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
  await screen.findAllByText(found)
  return { ...view, client }
}
