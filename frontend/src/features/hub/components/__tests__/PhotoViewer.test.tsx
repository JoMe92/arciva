import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AI_KEY } from '../../../ai/useAi'
import type { ImageHubAsset } from '../../../../shared/api/hub'
import PhotoViewer from '../PhotoViewer'

const ACTIONS = ['Assistant', 'Info', 'Export', 'Move to trash']

function Destination() {
  const { pathname, state } = useLocation()
  return <output aria-label="Destination">{JSON.stringify({ pathname, state })}</output>
}

function show(
  onClose = vi.fn(),
  projects: ImageHubAsset['projects'] = [],
  secondary?: ImageHubAsset,
  exported = false, count = 1
) {
  const onIndexChange = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(AI_KEY, { installed: true, enabled: true })
  const primary: ImageHubAsset = {
    asset_id: '1',
    original_filename: 'a.jpg',
    type: 'JPEG',
    preview_url: '/a.jpg',
    projects,
    exported,
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Destination />
        <PhotoViewer
          tiles={Array.from({ length: count }, (_, i) => ({ id: String(i+1), primary: { ...primary, asset_id: String(i+1) }, secondary, assetIds: secondary ? ['1',secondary.asset_id] : [String(i+1)], isPaired: Boolean(secondary) }))}
          index={0}
          total={count}
          onIndexChange={onIndexChange}
          onAdd={vi.fn()}
          onTurn={vi.fn()}
          onChangeDate={vi.fn()}
          onChangePlace={vi.fn()}
          onExport={vi.fn()}
          onShowDetails={vi.fn()}
          onDelete={vi.fn()}
          onClose={onClose}
        />
      </MemoryRouter>
    </QueryClientProvider>
  )
  return onIndexChange
}

beforeEach(() => {
  vi.stubGlobal('innerWidth', 1440)
  vi.stubGlobal('innerHeight', 900)
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([
  [360, 640],
  [390, 844],
  [844, 390],
  [1440, 900],
])('offers arrows beside the photo count at %i × %i', (width, height) => {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  const change = show(vi.fn(), [], undefined, false, 2)
  const arrows = screen.getByRole('group', { name: 'Image paginator' })
  expect(arrows.parentElement).toHaveTextContent('1 of 2')
  expect(arrows.parentElement?.contains(screen.getByRole('heading', { name: 'a.jpg' }))).toBe(
    width < 1024
  )
  expect(within(arrows).getByRole('button', { name: 'Previous photo' })).toBeDisabled()
  fireEvent.click(within(arrows).getByRole('button', { name: 'Next photo' }))
  expect(change).toHaveBeenCalledWith(1)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'f' })
  expect(screen.queryByRole('group', { name: 'Image paginator' })).toBeNull()
})

it('says with words what can be done with the photo', () => {
  show()
  const words = ACTIONS.map((name) => screen.getByRole('button', { name }).textContent)
  expect(words).toEqual(ACTIONS)
  expect(screen.getByText('1 of 1')).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Image paginator' })).toBeNull()
  expect(screen.queryByText(/without project edits/)).toBeNull()
})

it('marks dialog entries in the context menu of the open photo (MENU-3)', () => {
  show()
  fireEvent.contextMenu(screen.getByRole('img', { name: 'a.jpg' }), { button: 2 })
  for (const name of ['Add to project…', 'Export…'])
    expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
})

it('reverses a zoom step with either the keyboard or the buttons', () => {
  vi.stubGlobal('innerWidth', 1440)
  show()
  const dialog = screen.getByRole('dialog')
  const zoomOut = screen.getByRole('button', { name: 'Zoom out' })
  fireEvent.keyDown(dialog, { key: '+' })
  expect(screen.getByRole('button', { name: '1.2×, Fit the photo' })).toBeVisible()
  fireEvent.click(zoomOut)
  expect(zoomOut).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
  fireEvent.keyDown(dialog, { key: '-' })
  expect(zoomOut).toBeDisabled()
})

it('has its actions with words at the bottom of a phone, and the rest in a menu', () => {
  vi.stubGlobal('innerWidth', 390)
  show()
  expect(screen.getByTestId('photo-area')).toHaveClass('bg-photo-ground')
  const bar = within(screen.getByRole('group', { name: 'Photo' }))
  const buttons = bar.getAllByRole('button').map((button) => button.textContent)
  // What removes the photo is not beside what shares it.
  expect(buttons).toEqual(['Add', 'Info', 'Export', 'More', 'Trash'])
  fireEvent.click(bar.getByRole('button', { name: 'More actions' }))
  for (const name of ['Turn left', 'Turn right', 'Change capture date…', 'Change place…'])
    expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
})

it('zooms and fits a library photo on a phone without a pinch or a double tap', () => {
  vi.stubGlobal('innerWidth', 360)
  show()
  const zoom = within(screen.getByRole('group', { name: 'Zoom' }))
  const scale = () => screen.getByAltText('a.jpg').parentElement!.style.transform
  fireEvent.click(zoom.getByRole('button', { name: 'Zoom in' }))
  expect(scale()).toContain('scale(1.5)')
  fireEvent.click(zoom.getByRole('button', { name: 'Zoom out' }))
  expect(scale()).toContain('scale(1)')
  fireEvent.click(zoom.getByRole('button', { name: /Look closely/ }))
  expect(scale()).toContain('scale(2.5)')
  fireEvent.click(zoom.getByRole('button', { name: /Fit the photo/ }))
  expect(scale()).toContain('scale(1)')
})

it('leaves "Only the photo" with the first Escape, and the photo with the second', () => {
  const onClose = vi.fn()
  show(onClose)
  const dialog = screen.getByRole('dialog')
  const area = screen.getByTestId('photo-area')
  expect(dialog).toHaveClass('bg-photo-backdrop', 'text-on-photo')
  expect(area).toHaveClass('bg-photo-ground')
  expect(screen.getByText('The preview is not ready yet.')).toHaveClass('badge--photo')
  const hidden = () => Boolean(screen.getByRole('button', { name: 'Info' }).closest('.hidden'))
  fireEvent.keyDown(dialog, { key: 'f' })
  expect(area).toHaveClass('bg-photo-fullscreen')
  // The header stays in the page, but nobody sees it.
  expect(hidden()).toBe(true)
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(area).toHaveClass('bg-photo-ground')
  expect(onClose).not.toHaveBeenCalled()
  expect(hidden()).toBe(false)
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledOnce()
})

const versions = ['Alps', 'Baltic', 'Coast', 'Dunes'].map((title, index) => ({
  title,
  project_id: `p${index}`,
  linked_at: '',
  metadata_state: { edits: index % 2 ? { quick_fix: { exposure: index } } : null },
}))

it('takes the library original to the chosen project with the same photo open', () => {
  show(vi.fn(), versions)
  fireEvent.click(screen.getByRole('link', { name: 'Alps' }))
  expect(JSON.parse(screen.getByRole('status', { name: 'Destination' }).textContent!)).toEqual({
    pathname: '/projects/p0',
    state: { photo: '1' },
  })
})

it('distinguishes the original from both edited versions and hides the note with the controls', () => {
  show(vi.fn(), versions)
  expect(screen.getByText(/Original without project edits/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Baltic Edited' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Dunes Edited' })).toBeVisible()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'f' })
  expect(screen.queryByText(/without project edits/)).toBeNull()
})

it('offers every project under More on a phone and opens the chosen version', () => {
  vi.stubGlobal('innerWidth',390)
  show(vi.fn(), versions)
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  expect(screen.getByText(/Choose a project under More/)).toBeInTheDocument()
  const last = screen.getByRole('menuitem', { name: 'Open in Dunes' })
  expect(last).toHaveAttribute('aria-description', 'Edited')
  fireEvent.click(last)
  expect(JSON.parse(screen.getByRole('status', { name: 'Destination' }).textContent!)).toEqual({
    pathname: '/projects/p3',
    state: { photo: '1' },
  })
})

it('keeps the original even with only one project and does not request the edited picture', () => {
  const fetch = vi.fn(async () => new Response('{}', { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  show(vi.fn(), [versions[1]])
  expect(screen.getByText(/Original without project edits/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Baltic Edited' })).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})

it('does not call an imported export an original', () => {
  show(vi.fn(), [versions[0]], undefined, true)
  expect(screen.getByText(/Imported export without project edits/)).toBeVisible()
  expect(screen.queryByText(/Original without project edits/)).toBeNull()
})

it('opens the project version of a pair once and includes projects of either file', () => {
  show(vi.fn(), versions.slice(0, 2), {
    asset_id: 'raw',
    original_filename: 'a.cr3',
    type: 'RAW',
    projects: versions.slice(1, 3),
  })
  expect(screen.getAllByRole('link')).toHaveLength(3)
  expect(screen.getByRole('link', { name: 'Coast' })).toBeVisible()
  fireEvent.click(screen.getByRole('link', { name: 'Baltic Edited' }))
  expect(JSON.parse(screen.getByRole('status', { name: 'Destination' }).textContent!)).toEqual({
    pathname: '/projects/p1',
    state: { photo: 'raw' },
  })
})
