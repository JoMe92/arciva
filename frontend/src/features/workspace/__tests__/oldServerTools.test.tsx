import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { needsNewEdits, NEW_EDITS } from '../../../shared/api/newEdits'
import { askKeepsNewEdits } from '../../../shared/api/oldServer'
import { QuickFixPanel } from '../components/QuickFixPanel'
import { LAYER_TEMPLATES, layersFrom } from '../layers/templates'
import {
  copyChangedGroups,
  createDefaultQuickFixState,
  quickFixStateToPayload,
  showInBlackWhite,
  type QuickFixState,
} from '../quickFixState'

/** The tools with a server that would lose a part of what they save. */

const lines = {
  active: false,
  mode: 'both',
  lines: [],
  message: '',
  ratio: 1.5,
} as unknown as React.ComponentProps<typeof QuickFixPanel>['lines']

function show(state: QuickFixState = createDefaultQuickFixState(), compact = true) {
  const onApplyLook = vi.fn()
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <QuickFixPanel
          compact={compact}
          hasSelection
          selectionCount={1}
          cropping={false}
          lines={lines}
          onApplyLook={onApplyLook}
          quickFixState={state}
          onQuickFixChange={vi.fn()}
          onQuickFixGroupReset={vi.fn()}
          onQuickFixGlobalReset={vi.fn()}
          previewBusy
          onUndo={vi.fn()}
          onRedo={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>
  )
  return onApplyLook
}

const says = (features: string[]) => async () => Response.json({ features })
const NOTE = /needs? an update of the server/
const open = (tab: string, tool?: string) => {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${tab}`) }))
  if (tool) fireEvent.click(screen.getByRole('button', { name: tool }))
}

beforeEach(async () => {
  vi.stubGlobal('fetch', async (url: string) =>
    /features/.test(url) ? Response.json({ features: [] }) : Response.json([])
  )
  await askKeepsNewEdits(says([]))
})
afterEach(() => vi.unstubAllGlobals())

it('says why there are no looks, lines and grain like film, and leaves the rest', () => {
  show()
  open('Looks')
  expect(screen.getByText(NOTE)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'None' })).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Remove the look' })).toBeNull()

  open('Crop', 'Geometry')
  expect(screen.getByText(NOTE)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Find lines' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Draw lines' })).toBeDisabled()
  expect(screen.getAllByRole('slider', { name: 'Vertical' })[0]).toBeEnabled()

  open('Detail', 'Grain')
  expect(screen.getByText(NOTE)).toBeInTheDocument()
  expect(screen.getByRole('slider', { name: 'Amount' })).toBeEnabled()

  open('Light')
  expect(screen.queryByText(NOTE)).toBeNull()
  expect(screen.getByRole('slider', { name: 'Exposure' })).toBeEnabled()
})

it('can take a look off that waits', () => {
  const state = createDefaultQuickFixState()
  state.look = { id: 'l', name: 'Bright', strength: 1, adjustments: {} }
  const onApplyLook = show(state)
  open('Looks')
  fireEvent.click(screen.getByRole('button', { name: 'Remove the look' }))
  expect(onApplyLook).toHaveBeenCalledWith(null)
})

it('makes edits that this server keeps: black and white, layers, and both for other photos', () => {
  const colored = createDefaultQuickFixState()
  colored.color.saturation = 0.4
  const gray = showInBlackWhite(colored, true)
  expect(gray.blackWhite.enabled).toBe(true)
  expect(gray.color.saturation).toBe(0.4)
  expect(showInBlackWhite(gray, false)).toEqual(colored)

  const other = createDefaultQuickFixState()
  other.color.vibrance = 0.2
  const layered = { ...gray, layers: LAYER_TEMPLATES.flatMap((one) => layersFrom(one, [])) }
  const copied = copyChangedGroups(colored, layered, other)
  expect(copied.blackWhite.enabled).toBe(true)
  for (const state of [gray, layered, copied])
    expect(needsNewEdits(quickFixStateToPayload(state))).toBe(false)
})

// The last one: after a yes, a page does not ask again.
it('brings the tools back as soon as the server was updated', async () => {
  show()
  open('Looks')
  expect(screen.getByText(NOTE)).toBeInTheDocument()
  // The panel has asked as well, and got the old answer.
  expect(await askKeepsNewEdits(says([]))).toBe(false)
  await askKeepsNewEdits(says([NEW_EDITS]))
  await waitFor(() => expect(screen.queryByText(NOTE)).toBeNull())
  expect(screen.getByRole('button', { name: 'None' })).toBeEnabled()
})
