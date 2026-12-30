import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AI_KEY } from '../../../ai/useAi'
import type { ImageHubAsset } from '../../../../shared/api/hub'
import { projectVersions } from '../../projectVersions'
import { groupAssetsByPair } from '../../utils'
import PhotoViewer from '../PhotoViewer'

const ACTIONS = ['Assistant', 'Info', 'Export', 'Move to trash']

function Destination() {
  const { pathname, state } = useLocation()
  return <output aria-label="Destination">{JSON.stringify({ pathname, state })}</output>
}

const pair = { is_paired: true, pair_id: 'a' }
const raw: ImageHubAsset = {
  ...pair,
  asset_id: 'raw',
  original_filename: 'a.cr3',
  type: 'RAW',
}
const nextPhoto: ImageHubAsset = {
  asset_id: '2',
  original_filename: 'b.jpg',
  type: 'JPEG',
  preview_url: '/b.jpg',
}

function show(photo: Partial<ImageHubAsset> = {}, ...others: ImageHubAsset[]) {
  const onClose = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(AI_KEY, { installed: true, enabled: true })
  const primary: ImageHubAsset = {
    asset_id: '1',
    original_filename: 'a.jpg',
    type: 'JPEG',
    preview_url: '/a.jpg',
    ...photo,
  }
  const tiles = groupAssetsByPair([primary, ...others])
  function Viewer() {
    const [index, setIndex] = useState(0)
    return (
      <PhotoViewer
        tiles={tiles}
        index={index}
        total={tiles.length}
        onIndexChange={setIndex}
        onAdd={vi.fn()}
        onTurn={vi.fn()}
        onChangeDate={vi.fn()}
        onChangePlace={vi.fn()}
        onExport={vi.fn()}
        onShowDetails={vi.fn()}
        onDelete={vi.fn()}
        onClose={onClose}
      />
    )
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Destination />
        <Viewer />
      </MemoryRouter>
    </QueryClientProvider>
  )
  return onClose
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
  show(pair, raw, nextPhoto)
  const arrows = screen.getByRole('group', { name: 'Image paginator' })
  expect(arrows.parentElement).toHaveTextContent('1 of 2')
  expect(arrows.parentElement?.contains(screen.getByRole('heading', { name: 'a.jpg' }))).toBe(
    width < 1024
  )
  expect(within(arrows).getByRole('button', { name: 'Previous photo' })).toBeDisabled()
  fireEvent.click(within(arrows).getByRole('button', { name: 'Next photo' }))
  expect(screen.getByRole('dialog')).toHaveAccessibleName('b.jpg')
  expect(arrows.parentElement).toHaveTextContent('2 of 2')
  expect(within(arrows).getByRole('button', { name: 'Next photo' })).toBeDisabled()
  fireEvent.click(within(arrows).getByRole('button', { name: 'Previous photo' }))
  expect(screen.getByRole('dialog')).toHaveAccessibleName('a.jpg')
  expect(arrows.parentElement).toHaveTextContent('1 of 2')
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'f' })
  expect(screen.queryByRole('group', { name: 'Image paginator' })).toBeNull()
})

it('steps between loaded neighbours after a jump in a large library', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(AI_KEY, { installed: true, enabled: true })
  const tiles = groupAssetsByPair([
    { ...nextPhoto, asset_id: '1', original_filename: 'a.jpg', preview_url: '/a.jpg' },
    nextPhoto,
    { ...nextPhoto, asset_id: '3', original_filename: 'c.jpg', preview_url: '/c.jpg' },
  ])
  function Viewer() {
    const [index, setIndex] = useState(10_000)
    return (
      <PhotoViewer
        tiles={tiles}
        tileAt={(i) => tiles[i - 9999]}
        index={index}
        total={100_000}
        onIndexChange={setIndex}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />
    )
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Viewer />
      </MemoryRouter>
    </QueryClientProvider>
  )
  const arrows = within(screen.getByRole('group', { name: 'Image paginator' }))
  expect(screen.getByRole('dialog')).toHaveAccessibleName('b.jpg')
  fireEvent.click(arrows.getByRole('button', { name: 'Next photo' }))
  expect(screen.getByRole('dialog')).toHaveAccessibleName('c.jpg')
  expect(arrows.getByRole('button', { name: 'Next photo' })).toBeDisabled()
  fireEvent.click(arrows.getByRole('button', { name: 'Previous photo' }))
  expect(screen.getByRole('dialog')).toHaveAccessibleName('b.jpg')
  fireEvent.click(arrows.getByRole('button', { name: 'Previous photo' }))
  expect(screen.getByRole('dialog')).toHaveAccessibleName('a.jpg')
  expect(arrows.getByRole('button', { name: 'Previous photo' })).toBeDisabled()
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
  expect(scale()).toContain('scale(1.2)')
  fireEvent.click(zoom.getByRole('button', { name: 'Zoom out' }))
  expect(scale()).toContain('scale(1)')
  fireEvent.click(zoom.getByRole('button', { name: /Look closely/ }))
  expect(scale()).toContain('scale(2.5)')
  fireEvent.click(zoom.getByRole('button', { name: /Fit the photo/ }))
  expect(scale()).toContain('scale(1)')
})

it('leaves "Only the photo" with the first Escape, and the photo with the second', () => {
  const onClose = show()
  const dialog = screen.getByRole('dialog')
  const area = screen.getByTestId('photo-area')
  expect(dialog).toHaveClass('bg-photo-backdrop', 'text-on-photo')
  expect(area).toHaveClass('bg-photo-ground')
  expect(screen.queryByText('The preview is not ready yet.')).toBeNull()
  const info = screen.getByRole('button', { name: 'Info' })
  info.focus()
  fireEvent.keyDown(info, { key: 'f' })
  expect(area).toHaveClass('bg-photo-fullscreen')
  expect(info.closest('.hidden')).toHaveAttribute('inert')
  expect(dialog).toHaveFocus()
  fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
  expect(screen.getByRole('button', { name: 'Only the photo' })).toHaveFocus()
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(area).toHaveClass('bg-photo-ground')
  expect(onClose).not.toHaveBeenCalled()
  expect(info.closest('.hidden, [inert]')).toBeNull()
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledOnce()
})

it.each([390, 1440])(
  'keeps a way back from Only the photo while the next preview is missing at %i px',
  (width) => {
    vi.stubGlobal('innerWidth', width)
    const close = show({}, { ...nextPhoto, preview_url: null })
    const dialog = screen.getByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'Only the photo' }))
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(dialog).toHaveAccessibleName('b.jpg')
    const waiting = within(dialog).getByRole('status')
    expect(waiting).toHaveTextContent('The preview is not ready yet.')
    expect(waiting).toHaveClass('badge--photo')
    expect(screen.queryByRole('group', { name: 'Zoom' })).toBeNull()
    const name = width === 390 ? 'Show the controls' : 'Only the photo'
    const back = screen.getByRole('button', { name })
    expect(back).toBeVisible()
    fireEvent.click(back)
    expect(close).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Previous photo' }))
    expect(dialog).toHaveAccessibleName('a.jpg')
    expect(within(dialog).queryByRole('status')).toBeNull()
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled()
  }
)

const versions = ['Alps', 'Baltic', 'Coast', 'Dunes'].map((title, index) => ({
  title,
  project_id: `p${index}`,
  linked_at: '',
  metadata_state: { edits: index % 2 ? { quick_fix: { exposure: index } } : null },
}))

it('takes the library original to the chosen project with the same photo open', () => {
  show({ projects: versions })
  fireEvent.click(screen.getByRole('link', { name: 'Alps' }))
  expect(JSON.parse(screen.getByRole('status', { name: 'Destination' }).textContent!)).toEqual({
    pathname: '/projects/p0',
    state: { photo: '1' },
  })
})

it('distinguishes the original from both edited versions and hides the note with the controls', () => {
  show({ projects: versions })
  expect(screen.getByText(/Original without project edits/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Baltic Edited' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Dunes Edited' })).toBeVisible()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'f' })
  expect(screen.queryByText(/without project edits/)).toBeNull()
})

it('offers every project under More on a phone and opens the chosen version', () => {
  vi.stubGlobal('innerWidth', 390)
  show({ projects: versions })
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
  show({ projects: [versions[1]] })
  expect(screen.getByText(/Original without project edits/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Baltic Edited' })).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})

it('does not call an imported export an original', () => {
  show({ projects: [versions[0]], exported: true })
  expect(screen.getByText(/Imported export without project edits/)).toBeVisible()
  expect(screen.queryByText(/Original without project edits/)).toBeNull()
})

it('opens the project version of a pair once and includes projects of either file', () => {
  show({ ...pair, projects: versions.slice(0, 2) }, { ...raw, projects: versions.slice(1, 3) })
  expect(screen.getAllByRole('link')).toHaveLength(3)
  expect(screen.getByRole('link', { name: 'Coast' })).toBeVisible()
  fireEvent.click(screen.getByRole('link', { name: 'Baltic Edited' }))
  expect(JSON.parse(screen.getByRole('status', { name: 'Destination' }).textContent!)).toEqual({
    pathname: '/projects/p1',
    state: { photo: 'raw' },
  })
})

it('keeps the feedback on each file and compares personal stars only in their project', () => {
  const [tile] = groupAssetsByPair([
    { ...nextPhoto, ...pair, projects: [versions[0]] },
    { ...raw, projects: [versions[1]] },
  ])
  const navigate = vi.fn()
  const criteria = { gallery: 'studio', stars: 1, visitor: 8 }
  const [other, compared] = projectVersions(tile, navigate, {
    ...criteria,
    project: 'p0',
    mine: 5,
  })
  expect(other.state).toEqual({ photo: 'raw', feedback: criteria })
  expect(compared.state).toEqual({ photo: '2', feedback: { ...criteria, mine: 5 } })
  other.onSelect()
  expect(navigate).toHaveBeenCalledWith('/projects/p1', { state: other.state })
  const [unfiltered] = projectVersions(tile, navigate, { project: 'p0', mine: 5 })
  expect(unfiltered.state).toEqual({ photo: 'raw' })
})
