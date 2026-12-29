import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { AI_KEY } from '../../../ai/useAi'
import type { ImageHubAsset } from '../../../../shared/api/hub'
import PhotoViewer from '../PhotoViewer'

const mocks = vi.hoisted(() => ({ compact: false }))
vi.mock('../../../../shared/hooks/useCompactLayout', async (original) => ({
  ...(await original<object>()),
  useCompactLayout: () => ({ compact: mocks.compact, short: false }),
}))

const ACTIONS = ['Assistant', 'Info', 'Export', 'Move to trash']

function Destination() {
  const { pathname, state } = useLocation()
  return <output aria-label="Destination">{JSON.stringify({ pathname, state })}</output>
}

function show(
  onClose = vi.fn(),
  projects: ImageHubAsset['projects'] = [],
  secondary?: ImageHubAsset,
  exported = false
) {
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
          tiles={[
            {
              id: '1',
              primary,
              secondary,
              assetIds: secondary ? ['1', secondary.asset_id] : ['1'],
              isPaired: Boolean(secondary),
            },
          ]}
          index={0}
          total={1}
          onIndexChange={vi.fn()}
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
}

beforeEach(() => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }))
})

it('says with words what can be done with the photo', () => {
  mocks.compact = false
  show()
  const words = ACTIONS.map((name) => screen.getByRole('button', { name }).textContent)
  expect(words).toEqual(ACTIONS)
  expect(screen.getByText('1 of 1')).toBeInTheDocument()
  expect(screen.queryByText(/without project edits/)).toBeNull()
})

it('marks dialog entries in the context menu of the open photo (MENU-3)', () => {
  mocks.compact = false
  show()
  fireEvent.contextMenu(screen.getByRole('img', { name: 'a.jpg' }), { button: 2 })
  for (const name of ['Add to project…', 'Export…'])
    expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
})

it('has its actions with words at the bottom of a phone, and the rest in a menu', () => {
  mocks.compact = true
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

it('leaves "Only the photo" with the first Escape, and the photo with the second', () => {
  mocks.compact = false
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
  mocks.compact = false
  show(vi.fn(), versions)
  fireEvent.click(screen.getByRole('link', { name: 'Alps' }))
  expect(JSON.parse(screen.getByRole('status', { name: 'Destination' }).textContent!)).toEqual({
    pathname: '/projects/p0',
    state: { photo: '1' },
  })
})

it('distinguishes the original from both edited versions and hides the note with the controls', () => {
  mocks.compact = false
  show(vi.fn(), versions)
  expect(screen.getByText(/Original without project edits/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Baltic Edited' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Dunes Edited' })).toBeVisible()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'f' })
  expect(screen.queryByText(/without project edits/)).toBeNull()
})

it('offers every project under More on a phone and opens the chosen version', () => {
  mocks.compact = true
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
  mocks.compact = false
  const fetch = vi.fn(async () => new Response('{}', { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  show(vi.fn(), [versions[1]])
  expect(screen.getByText(/Original without project edits/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Baltic Edited' })).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})

it('does not call an imported export an original', () => {
  mocks.compact = false
  show(vi.fn(), [versions[0]], undefined, true)
  expect(screen.getByText(/Imported export without project edits/)).toBeVisible()
  expect(screen.queryByText(/Original without project edits/)).toBeNull()
})

it('opens the project version of a pair once and includes projects of either file', () => {
  mocks.compact = false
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
