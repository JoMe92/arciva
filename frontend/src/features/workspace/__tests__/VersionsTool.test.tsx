import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { VersionsTool } from '../components/VersionsTool'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'
import { deleteVersion, fetchVersions, saveVersion } from '../../../shared/api/editVersions'

vi.mock('../../../shared/api/editVersions', () => ({
  fetchVersions: vi.fn(),
  saveVersion: vi.fn(),
  deleteVersion: vi.fn(),
}))

const mono = { id: 'v1', name: 'Mono', adjustments: { color: { saturation: -1 } } }
const plain = { id: 'v2', name: 'Unedited', adjustments: {} }

function renderTool(edit?: (state: QuickFixState) => void) {
  const state = createDefaultQuickFixState()
  edit?.(state)
  const onApply = vi.fn()
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <VersionsTool projectId="p" photoId="a" state={state} disabled={false} onApply={onApply} />
    </QueryClientProvider>
  )
  return onApply
}

describe('VersionsTool', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchVersions).mockResolvedValue([mono, plain])
    vi.mocked(saveVersion).mockResolvedValue(mono)
    vi.mocked(deleteVersion).mockResolvedValue()
  })

  it('applies versions and marks the one in use', async () => {
    const onApply = renderTool((state) => {
      state.color.saturation = -1
    })
    expect(await screen.findByRole('button', { name: 'Mono' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Unedited' }))
    expect(onApply).toHaveBeenCalledWith(createDefaultQuickFixState())
  })

  it('saves the edits with the crop', async () => {
    renderTool((state) => {
      state.crop.rotation = 5
    })
    await screen.findByRole('button', { name: 'Mono' })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Mono ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
    await waitFor(() => expect(saveVersion).toHaveBeenCalled())
    const [project, photo, sent] = vi.mocked(saveVersion).mock.calls[0]
    expect([project, photo, sent.name]).toEqual(['p', 'a', 'Mono'])
    expect(sent.adjustments.crop).toMatchObject({ rotation: 5 })
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus())
    expect(screen.getByRole('textbox')).toHaveValue('')
  })

  it('asks before it deletes', async () => {
    renderTool()
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Mono' }))
    expect(deleteVersion).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Mono for good' }))
    await waitFor(() => expect(deleteVersion).toHaveBeenCalledWith('p', 'a', 'v1'))
  })
})
