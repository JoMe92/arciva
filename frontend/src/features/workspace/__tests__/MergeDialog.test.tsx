import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MergeDialog } from '../MergeDialog'
import * as api from '../../../shared/api/photoMerges'

vi.mock('../../../shared/api/photoMerges', () => ({ previewMerge: vi.fn(), mergePhotos: vi.fn() }))

const onClose = vi.fn()
const onMerged = vi.fn()
const open = (kind: api.MergeKind, hasEdits = false) =>
  render(
    <MergeDialog
      kind={kind}
      photos={[
        { id: 'a', hasEdits },
        { id: 'b', hasEdits: false },
      ]}
      projectId="project"
      onMerged={onMerged}
      onClose={onClose}
    />
  )
const button = () => screen.getByRole('button', { name: 'Merge' })
const picture = () => screen.findByAltText('Preview of the merged photo')

describe('MergeDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    let count = 0
    URL.createObjectURL = vi.fn(() => `blob:${++count}`)
    URL.revokeObjectURL = vi.fn()
    vi.mocked(api.previewMerge).mockResolvedValue(new Blob(['x']))
    vi.mocked(api.mergePhotos).mockResolvedValue({ asset_id: 'new' })
  })

  it('shows the result before it makes the photo', async () => {
    const { unmount } = open('hdr')
    expect(button()).toBeDisabled()
    expect(await picture()).toHaveAttribute('src', 'blob:1')
    expect(screen.queryByLabelText('Shape')).toBeNull()
    fireEvent.click(screen.getByLabelText('Stack the photos below the new one'))
    fireEvent.click(button())
    await waitFor(() => expect(onMerged).toHaveBeenCalledWith('new'))
    expect(api.mergePhotos).toHaveBeenCalledWith('project', {
      kind: 'hdr',
      asset_ids: ['a', 'b'],
      shape: undefined,
      stack: true,
    })
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1')
  })

  it('makes a new preview for another shape, and ignores a late one', async () => {
    let late = (_: Blob) => {}
    vi.mocked(api.previewMerge).mockReturnValueOnce(new Promise((resolve) => (late = resolve)))
    open('panorama')
    fireEvent.change(screen.getByLabelText('Shape'), { target: { value: 'flat' } })
    expect(await picture()).toHaveAttribute('src', 'blob:1')
    await act(async () => late(new Blob(['old'])))
    expect(await picture()).toHaveAttribute('src', 'blob:1')
    const [first, second] = vi.mocked(api.previewMerge).mock.calls
    expect(first[2]?.aborted).toBe(true)
    expect(second[1]).toEqual({ kind: 'panorama', asset_ids: ['a', 'b'], shape: 'flat' })
  })

  it('says which photo does not fit', async () => {
    vi.mocked(api.previewMerge).mockRejectedValue(new Error('“b.jpg” has too little in common.'))
    open('panorama')
    expect(await screen.findByRole('alert')).toHaveTextContent('“b.jpg” has too little in common.')
    expect(button()).toBeDisabled()
  })

  it('stays open if the photo cannot be made', async () => {
    vi.mocked(api.mergePhotos).mockRejectedValue(new Error('No connection.'))
    open('hdr', true)
    expect(screen.getByText(/Their edits are not used/)).toBeInTheDocument()
    await picture()
    fireEvent.click(button())
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(button()).toBeEnabled()
    expect(onMerged).not.toHaveBeenCalled()
  })
})
