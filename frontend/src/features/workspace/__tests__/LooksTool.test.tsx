import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LooksTool } from '../components/LooksTool'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'
import { deleteLook, fetchLooks, saveLook } from '../../../shared/api/looks'

vi.mock('../../../shared/api/looks', () => ({
  fetchLooks: vi.fn(),
  saveLook: vi.fn(),
  deleteLook: vi.fn(),
}))

const evening = { id: 'l1', name: 'Evening', adjustments: { color: { temperature: 0.4, tint: 0 } } }

function renderTool(edit?: (state: QuickFixState) => void) {
  const state = createDefaultQuickFixState()
  edit?.(state)
  const onApply = vi.fn()
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <LooksTool state={state} disabled={false} onApply={onApply} />
    </QueryClientProvider>
  )
  return onApply
}

describe('LooksTool', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchLooks).mockResolvedValue([evening])
    vi.mocked(saveLook).mockResolvedValue(evening)
    vi.mocked(deleteLook).mockResolvedValue()
  })

  it('applies saved and built-in looks and marks the one in use', async () => {
    const onApply = renderTool((state) => {
      state.color.temperature = 0.4
      state.crop.rotation = 5
    })
    const button = await screen.findByRole('button', { name: 'Evening' })
    expect(button).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button)
    expect(onApply.mock.calls[0][0].color.temperature).toBe(0.4)
    fireEvent.click(screen.getByRole('button', { name: 'Mono' }))
    expect(onApply.mock.calls[1][0].color.saturation).toBe(-1)
  })

  it('saves the edits without the crop', async () => {
    renderTool((state) => {
      state.exposure.exposure = 0.5
      state.crop.rotation = 5
    })
    await screen.findByRole('button', { name: 'Evening' })
    fireEvent.click(screen.getByRole('button', { name: 'Save my edits as a look…' }))
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: ' Evening ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
    await waitFor(() => expect(saveLook).toHaveBeenCalled())
    const sent = vi.mocked(saveLook).mock.calls[0][0]
    expect(sent.name).toBe('Evening')
    expect(Object.keys(sent.adjustments)).toEqual(['exposure'])
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
  })

  it('does not offer saving for a photo that is only cropped', () => {
    renderTool((state) => {
      state.crop.rotation = 5
    })
    expect(screen.getByRole('button', { name: 'Save my edits as a look…' })).toBeDisabled()
  })

  it('replaces a look with the edits of the photo', async () => {
    renderTool((state) => {
      state.exposure.exposure = 0.5
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Evening' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Replace with the edits of this photo' }))
    await waitFor(() => expect(saveLook).toHaveBeenCalled())
    expect(vi.mocked(saveLook).mock.calls[0][0].name).toBe('Evening')
  })

  it('deletes only after a second tap', async () => {
    renderTool()
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Evening' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Evening' }))
    expect(deleteLook).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Evening for good' }))
    await waitFor(() => expect(vi.mocked(deleteLook).mock.calls[0][0]).toBe('l1'))
  })
})
