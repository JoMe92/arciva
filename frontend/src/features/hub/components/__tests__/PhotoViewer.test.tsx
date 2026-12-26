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

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(AI_KEY, { installed: true, enabled: true })
  const primary = { asset_id: '1', original_filename: 'a.jpg', type: 'JPEG', projects: [] }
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
          onClose={vi.fn()}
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
})

it('has its actions with words at the bottom of a phone, and the rest in a menu', () => {
  mocks.compact = true
  show()
  const bar = within(screen.getByRole('group', { name: 'Photo' }))
  const buttons = bar.getAllByRole('button').map((button) => button.textContent)
  // What removes the photo is not beside what shares it.
  expect(buttons).toEqual(['Add', 'Info', 'Export', 'More', 'Trash'])
  fireEvent.click(bar.getByRole('button', { name: 'More actions' }))
  for (const name of ['Turn left', 'Turn right', 'Change capture date', 'Change place'])
    expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
})
