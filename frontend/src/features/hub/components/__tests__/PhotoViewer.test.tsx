import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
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
          onExport={vi.fn()}
          onShowDetails={vi.fn()}
          onDelete={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>
  )
  return ACTIONS.map((name) => screen.getByRole('button', { name }).textContent)
}

beforeEach(() => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }))
})

it('says with words what can be done with the photo', () => {
  mocks.compact = false
  expect(show()).toEqual(ACTIONS)
})

it('has only icons on a phone, where there is no room', () => {
  mocks.compact = true
  expect(show()).toEqual(ACTIONS.map(() => ''))
})
