import { useEffect, useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LooksTool } from '../components/LooksTool'
import { applyLook, previewOf, type Look } from '../lookSteps'
import { createDefaultQuickFixState, createLayerLook, type QuickFixState } from '../quickFixState'
import { useThumbRender } from '../worker/useThumbRender'
import { deleteLook, fetchLooks, saveLook, updateLook } from '../../../shared/api/looks'

vi.mock('../../../shared/api/looks', () => ({
  fetchLooks: vi.fn(),
  saveLook: vi.fn(),
  updateLook: vi.fn(),
  deleteLook: vi.fn(),
}))
vi.mock('../lookSteps', { spy: true })

// Which file a tile starts from.
vi.mock('../worker/useThumbRender', () => ({
  useThumbRender: vi.fn((id: string, url: string | null) => {
    sources.set(id.split(':').at(-1) ?? '', url)
    return null
  }),
}))
const sources = vi.hoisted(() => new Map<string, string | null>())
const sourceOf = (tile: HTMLElement) => sources.get(tile.dataset.look ?? '')

const evening = {
  id: 'l1',
  name: 'Evening',
  category: 'color',
  adjustments: { color: { temperature: 0.4, tint: 0 } },
}

function renderTool(edit?: (state: QuickFixState) => void) {
  const first = createDefaultQuickFixState()
  edit?.(first)
  const onApply = vi.fn()
  const onNotify = vi.fn()
  let now = first
  function Tool() {
    const [state, setState] = useState(first)
    useEffect(() => {
      now = state
    }, [state])
    return (
      <LooksTool
        state={state}
        disabled={false}
        onApply={(look: Look | null) => {
          onApply(look)
          setState(applyLook(state, look, false))
        }}
        onNotify={onNotify}
        onSlide={setState}
      />
    )
  }
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Tool />
    </QueryClientProvider>
  )
  return { onApply, onNotify, state: () => now }
}
const look = (name: string | RegExp) => screen.getByRole('button', { name })
const openMenu = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Actions for Evening' }))
}

describe('LooksTool', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchLooks).mockResolvedValue([evening])
    vi.mocked(saveLook).mockResolvedValue(evening)
    vi.mocked(updateLook).mockResolvedValue(evening)
    vi.mocked(deleteLook).mockResolvedValue()
  })

  afterEach(() => {
    act(() => onlineManager.setOnline(true))
  })

  it('keeps built-in looks usable while the first answer waits for the network', async () => {
    onlineManager.setOnline(false)
    const { state } = renderTool()
    expect(fetchLooks).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Mono' })).toBeInTheDocument()
    expect(screen.getByText('No connection')).toBeVisible()
    expect(screen.getByText(/Your looks will load automatically/)).toBeVisible()
    fireEvent.click(look('Own'))
    expect(screen.queryByText(/You have no looks/)).not.toBeInTheDocument()
    fireEvent.click(look('All'))
    fireEvent.click(look('Mono'))
    expect(state().look?.id).toBe('mono')

    act(() => onlineManager.setOnline(true))
    expect(look('Mono')).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByRole('button', { name: 'Evening' })).toBeEnabled()
    expect(screen.queryByText('No connection')).not.toBeInTheDocument()
    act(() => onlineManager.setOnline(false))
    expect(screen.queryByText('No connection')).not.toBeInTheDocument()
    fireEvent.click(look('Evening'))
    expect(state().look?.id).toBe('l1')
  })

  it('offers built-in looks while loading and lets the user retry a failed request', async () => {
    vi.mocked(fetchLooks).mockRejectedValueOnce(new Error('unavailable'))
    renderTool()
    expect(screen.queryByRole('button', { name: 'Mono' })).toBeInTheDocument()
    expect(screen.getByText('Loading your looks…')).toBeVisible()
    expect(await screen.findByRole('alert')).toHaveTextContent('Your looks could not be loaded.')
    fireEvent.click(look('Try again'))
    expect(look('Mono')).toBeEnabled()
    expect(await screen.findByRole('button', { name: 'Evening' })).toBeEnabled()
  })

  it('marks the look in use, also after other edits, and "None" takes it away', async () => {
    const { state } = renderTool((edit) => (edit.exposure.exposure = 0.5))
    await screen.findByRole('button', { name: 'Evening' })
    expect(look('None')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(look('Evening'))
    expect(look('Evening')).toHaveAttribute('aria-pressed', 'true')
    expect(look('None')).toHaveAttribute('aria-pressed', 'false')
    expect(state().exposure.exposure).toBe(0.5)
    fireEvent.click(look('Mono'))
    expect(state().look?.id).toBe('mono')
    fireEvent.click(look('None'))
    expect(state().look).toBeNull()
    expect(state().exposure.exposure).toBe(0.5)
  })

  it('has a strength with the name of the look, once there is one', async () => {
    const { state } = renderTool()
    await screen.findByRole('button', { name: 'Evening' })
    // It keeps its place, but there is nothing to set yet.
    const bar = screen.getByLabelText('Strength').closest('.panel-bar')
    expect(bar).toHaveClass('invisible')
    fireEvent.click(look('Evening'))
    expect(bar).not.toHaveClass('invisible')
    const slider = screen.getByRole('slider', { name: 'Strength: Evening' })
    fireEvent.change(slider, { target: { value: 40 } })
    expect(state().look?.strength).toBeCloseTo(0.4)
    expect(look('Evening')).toHaveAttribute('aria-pressed', 'true')
  })

  it('only prepares pictures for the visible group and keeps them while strength changes', async () => {
    const saved = applyLook(createDefaultQuickFixState(), evening, false)
    const client = new QueryClient()
    const photo = { id: 'a1', type: 'JPEG' as const, thumbSrc: '/thumb' }
    const tool = (strength: number, withPhoto = true) => (
      <QueryClientProvider client={client}>
        <LooksTool
          state={{ ...saved, look: { ...saved.look!, strength } }}
          saved={saved}
          disabled={false}
          photo={withPhoto ? photo : null}
          onApply={vi.fn()}
          onSlide={vi.fn()}
        />
      </QueryClientProvider>
    )
    const { rerender } = render(tool(1, false))
    await screen.findByRole('button', { name: 'Evening' })
    expect(previewOf).not.toHaveBeenCalled()
    fireEvent.click(look('Own'))
    rerender(tool(1))
    expect(vi.mocked(previewOf).mock.calls.map(([, entry]) => entry?.name)).toEqual([
      undefined,
      'Evening',
    ])
    rerender(tool(0.6))
    expect(previewOf).toHaveBeenCalledTimes(2)
    fireEvent.click(look('All'))
  })

  it('previews effects at their opacity without reading strokes of a painted mask', async () => {
    const state = createDefaultQuickFixState()
    const layer = { id: 'a', name: 'Glow', opacity: 0.3, enabled: true, look: createLayerLook() }
    layer.look.detail.clarity = -1
    const strokes = vi.fn(() => [])
    state.layers = [
      { ...layer, mask: [] },
      {
        ...layer,
        id: 'b',
        mask: [
          {
            type: 'brush',
            get strokes() {
              return strokes()
            },
          },
        ],
      },
    ]
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LooksTool
          state={state}
          disabled={false}
          photo={{ id: 'a1', type: 'JPEG', thumbSrc: '/thumb' }}
          onApply={vi.fn()}
          onSlide={vi.fn()}
        />
      </QueryClientProvider>
    )
    await screen.findByRole('button', { name: 'Evening' })
    expect(strokes).not.toHaveBeenCalled()
    const tiles = vi.mocked(useThumbRender).mock.calls
    for (const id of ['', 'l1', 'mono'])
      expect(tiles.find(([key]) => key === `a1:look:${id}`)?.[2]?.layers).toMatchObject([
        { opacity: 0.3, adjustments: { clarity: { amount: -1 } } },
      ])
  })

  it('shows a RAW photo with the camera profile it has after a tap', async () => {
    const profiled = { ...evening, adjustments: { profile: 'fujifilm-velvia' } }
    vi.mocked(fetchLooks).mockResolvedValue([profiled])
    const src = '/v1/assets/a1'
    const photo = { id: 'a1', type: 'RAW', thumbSrc: `${src}/thumb`, previewSrc: `${src}/preview` }
    const state = createDefaultQuickFixState()
    state.profile = { ...state.profile, id: 'fujifilm-acros' }
    const tool = (type: 'RAW' | 'JPEG') => (
      <QueryClientProvider client={new QueryClient()}>
        <LooksTool
          state={state}
          disabled={false}
          photo={{ ...photo, type }}
          onApply={vi.fn()}
          onSlide={vi.fn()}
        />
      </QueryClientProvider>
    )
    const shownFiles = async () => {
      await screen.findByRole('button', { name: 'Evening' })
      return ['None', 'Mono', 'Evening'].map((name) => sourceOf(look(name)))
    }
    const { unmount } = render(tool('RAW'))
    const [none, mono, own] = await shownFiles()
    expect(none).toContain('/a1/developed/fujifilm-acros/thumb')
    expect(mono).toBe(none)
    expect(own).toContain('/a1/developed/fujifilm-velvia/thumb')
    unmount()
    render(tool('JPEG'))
    expect(new Set(await shownFiles())).toEqual(new Set([`${src}/thumb`]))
  })

  it('has no strength for a look that only sets a camera profile', async () => {
    renderTool((state) => {
      const adjustments = { profile: 'fujifilm-velvia' }
      state.look = { id: 'l1', name: 'Evening', strength: 1, adjustments: {} }
      vi.mocked(fetchLooks).mockResolvedValue([{ ...evening, adjustments }])
    })
    expect(await screen.findByRole('button', { name: 'Evening' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    const slider = screen.getByLabelText('Strength: Evening')
    expect(slider).toBeDisabled()
    expect(slider.closest('.panel-bar')).toHaveClass('invisible')
  })

  it('shows one group at a time', async () => {
    renderTool()
    await screen.findByRole('button', { name: 'Evening' })
    fireEvent.click(look('Black & White'))
    expect(look('Mono')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Evening' })).not.toBeInTheDocument()
    fireEvent.click(look('Own'))
    expect(look('Evening')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Mono' })).not.toBeInTheDocument()
    fireEvent.click(look('All'))
  })

  it('suggests the group of what the photo looks like', async () => {
    renderTool()
    await screen.findByRole('button', { name: 'Evening' })
    fireEvent.click(look('Mono'))
    fireEvent.click(look(/^\+ Save/))
    expect(screen.getByRole('combobox', { name: 'Group' })).toHaveValue('bw')
  })

  it('still shows a look that was deleted', async () => {
    renderTool((edit) => {
      edit.look = { id: 'gone', name: 'Old one', strength: 1, adjustments: {} }
    })
    const tile = await screen.findByRole('button', { name: 'Old one Only in this photo' })
    expect(tile).toHaveAttribute('aria-pressed', 'true')
  })

  it('saves the chosen parts under a name and in a group', async () => {
    const { onNotify } = renderTool((edit) => {
      edit.exposure.exposure = 0.5
      edit.vignette.amount = -0.2
      edit.crop.rotation = 5
    })
    await screen.findByRole('button', { name: 'Evening' })
    fireEvent.click(look(/^\+ Save/))
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: ' Evening ' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Group' }), { target: { value: 'film' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Vignette' }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
    await waitFor(() => expect(saveLook).toHaveBeenCalled())
    const sent = vi.mocked(saveLook).mock.calls[0][0]
    expect(sent).toMatchObject({ name: 'Evening', category: 'film' })
    expect(Object.keys(sent.adjustments)).toEqual(['exposure'])
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('“Evening” is saved.'))
  })

  it('does not offer saving for a photo that is only cropped', async () => {
    renderTool((edit) => (edit.crop.rotation = 5))
    await screen.findByRole('button', { name: 'Evening' })
    expect(look(/^\+ Save/)).toBeDisabled()
  })

  it('renames and updates a look in its menu', async () => {
    renderTool((edit) => (edit.exposure.exposure = 0.5))
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Change name and group…' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Late' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(updateLook).toHaveBeenCalledWith('l1', { name: 'Late', category: 'color' })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /Update with this photo/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(updateLook).toHaveBeenCalledTimes(2))
    const [, changes] = vi.mocked(updateLook).mock.calls[1]
    expect(Object.keys(changes.adjustments ?? {})).toEqual(['exposure'])
  })

  it('says why a look could not be saved, and keeps what was entered', async () => {
    vi.mocked(updateLook).mockRejectedValue(new Error('No connection.'))
    renderTool()
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Change name and group…' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Late' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Late')
  })

  it('asks before it deletes', async () => {
    renderTool()
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(deleteLook).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Evening for good' }))
    await waitFor(() => expect(vi.mocked(deleteLook).mock.calls[0][0]).toBe('l1'))
  })

  it('gives the focus to the next look after deleting', async () => {
    const late = { ...evening, id: 'l2', name: 'Late' }
    vi.mocked(fetchLooks).mockResolvedValue([evening, late])
    vi.mocked(deleteLook).mockImplementation(async () => {
      vi.mocked(fetchLooks).mockResolvedValue([late])
    })
    renderTool()
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Evening for good' }))
    await waitFor(() => expect(look('Late')).toHaveFocus())
    expect(screen.queryByRole('button', { name: 'Evening' })).not.toBeInTheDocument()
  })

  it('saves in a new group, but not under the name of a look of Arciva', async () => {
    renderTool((edit) => (edit.exposure.exposure = 0.5))
    await screen.findByRole('button', { name: 'Evening' })
    fireEvent.click(look(/^\+ Save/))
    const name = screen.getByRole('textbox', { name: 'Name' })
    const save = screen.getByRole('button', { name: 'Save' })
    fireEvent.change(name, { target: { value: 'kräftig' } })
    expect(save).toBeDisabled()
    expect(screen.getByText(/Arciva has a look with this name itself/)).toBeVisible()
    fireEvent.change(name, { target: { value: 'Norway' } })
    expect(save).toBeEnabled()
    const group = screen.getByRole('combobox', { name: 'Group' })
    fireEvent.change(group, { target: { value: ' new ' } })
    expect(save).toBeDisabled()
    const field = screen.getByRole('textbox', { name: 'Name of the group' })
    fireEvent.change(field, { target: { value: ' Travel ' } })
    fireEvent.click(save)
    await waitFor(() => expect(saveLook).toHaveBeenCalled())
    expect(vi.mocked(saveLook).mock.calls[0][0]).toMatchObject({
      name: 'Norway',
      category: 'Travel',
    })
  })

  it('sends the look of the photo along, and says what can differ', async () => {
    renderTool((edit) => {
      edit.exposure.exposure = 0.5
      const adjustments = { clarity: { amount: 0.3 } }
      edit.look = { id: 'l1', name: 'Evening', strength: 0.7, adjustments }
    })
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /Update with this photo/ }))
    expect(screen.getByText(/Fine details can look slightly different/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(updateLook).toHaveBeenCalled())
    const [, changes] = vi.mocked(updateLook).mock.calls[0]
    expect(Object.keys(changes.adjustments ?? {})).toEqual(['exposure'])
    expect(changes.over).toMatchObject({ strength: 0.7, adjustments: { clarity: {} } })
  })
})
