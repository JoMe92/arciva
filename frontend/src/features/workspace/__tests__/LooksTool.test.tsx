import { useEffect, useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LooksTool } from '../components/LooksTool'
import { applyLook, type Look } from '../lookSteps'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'
import { deleteLook, fetchLooks, saveLook, updateLook } from '../../../shared/api/looks'

vi.mock('../../../shared/api/looks', () => ({
  fetchLooks: vi.fn(),
  saveLook: vi.fn(),
  updateLook: vi.fn(),
  deleteLook: vi.fn(),
}))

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
  return { onApply, state: () => now }
}
const look = (name: string) => screen.getByRole('button', { name })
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

  it('has a strength in its place, which works once there is a look', async () => {
    const { state } = renderTool()
    await screen.findByRole('button', { name: 'Evening' })
    expect(screen.getByRole('slider', { name: 'Strength' })).toBeDisabled()
    fireEvent.click(look('Evening'))
    fireEvent.change(screen.getByRole('slider', { name: 'Strength' }), { target: { value: 40 } })
    expect(state().look?.strength).toBeCloseTo(0.4)
    expect(look('Evening')).toHaveAttribute('aria-pressed', 'true')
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
    fireEvent.click(look('+ Save…'))
    expect(screen.getByRole('combobox', { name: 'Group' })).toHaveValue('bw')
  })

  it('still shows a look that was deleted', async () => {
    renderTool((edit) => {
      edit.look = { id: 'gone', name: 'Old one', strength: 1, adjustments: {} }
    })
    expect(await screen.findByRole('button', { name: 'Old one' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('saves the chosen parts under a name and in a group', async () => {
    renderTool((edit) => {
      edit.exposure.exposure = 0.5
      edit.vignette.amount = -0.2
      edit.crop.rotation = 5
    })
    await screen.findByRole('button', { name: 'Evening' })
    fireEvent.click(look('+ Save…'))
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
    expect(await screen.findByRole('status')).toHaveTextContent('“Evening” is saved.')
  })

  it('does not offer saving for a photo that is only cropped', async () => {
    renderTool((edit) => (edit.crop.rotation = 5))
    await screen.findByRole('button', { name: 'Evening' })
    expect(look('+ Save…')).toBeDisabled()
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
})
