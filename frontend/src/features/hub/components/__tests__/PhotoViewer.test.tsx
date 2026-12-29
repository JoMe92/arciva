import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { AI_KEY } from '../../../ai/useAi'
import type { HubTile } from '../../types'
import PhotoViewer from '../PhotoViewer'

const mocks = vi.hoisted(() => ({ compact: false }))
vi.mock('../../../../shared/hooks/useCompactLayout', async (original) => ({
  ...(await original<object>()),
  useCompactLayout: () => ({ compact: mocks.compact, short: false }),
}))

const ACTIONS = ['Assistant', 'Info', 'Export', 'Move to trash']

function show(onClose = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(AI_KEY, { installed: true, enabled: true })
  const primary = {
    asset_id: '1',
    original_filename: 'a.jpg',
    type: 'JPEG',
    preview_url: '/a.jpg',
    projects: [],
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PhotoViewer
          tiles={[{ primary } as unknown as HubTile]}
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
  const hidden = () => Boolean(screen.getByRole('button', { name: 'Info' }).closest('.hidden'))
  fireEvent.keyDown(dialog, { key: 'f' })
  // The header stays in the page, but nobody sees it.
  expect(hidden()).toBe(true)
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  expect(hidden()).toBe(false)
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledOnce()
})
