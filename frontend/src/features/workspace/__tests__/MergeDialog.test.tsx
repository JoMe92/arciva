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
const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Merge' })
const picture = () => screen.findByAltText('Preview of the merged photo')

function delayPreview() {
  let finish!: (picture: Blob) => void
  vi.mocked(api.previewMerge).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
  return () => act(async () => finish(new Blob(['x'])))
}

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
    const image = await picture()
    expect(image).toHaveAttribute('src', 'blob:1')
    fireEvent.load(image)
    expect(screen.queryByRole('group', { name: 'Shape' })).toBeNull()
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
    const late = delayPreview()
    open('panorama')
    fireEvent.click(screen.getByRole('radio', { name: /^Flat/ }))
    expect(await picture()).toHaveAttribute('src', 'blob:1')
    await late()
    expect(await picture()).toHaveAttribute('src', 'blob:1')
    const [first, second] = vi.mocked(api.previewMerge).mock.calls
    expect(first[2]?.aborted).toBe(true)
    expect(second[1]).toEqual({ kind: 'panorama', asset_ids: ['a', 'b'], shape: 'flat' })
  })

  it('waits for a fresh preview when returning to Automatic before Flat arrives', async () => {
    const { unmount } = open('panorama')
    fireEvent.load(await picture())
    expect(button()).toBeEnabled()
    const flat = delayPreview()
    const automatic = delayPreview()
    fireEvent.click(screen.getByRole('radio', { name: /^Flat/ }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1')
    fireEvent.click(screen.getByRole('radio', { name: /^Automatic/ }))
    expect(screen.queryByAltText('Preview of the merged photo')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Making a preview…')
    expect(button()).toBeDisabled()
    fireEvent.submit(button().form!)
    expect(api.mergePhotos).not.toHaveBeenCalled()

    await flat()
    expect(screen.queryByAltText('Preview of the merged photo')).toBeNull()
    await automatic()
    const image = await picture()
    expect(image).toHaveAttribute('src', 'blob:2')
    expect(image).not.toBeVisible()
    expect(button()).toBeDisabled()
    fireEvent.load(image)
    expect(image).toBeVisible()
    expect(screen.queryByRole('status')).toBeNull()
    expect(button()).toBeEnabled()
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:2')
  })

  it('retries an HDR preview in place and keeps the stack choice', async () => {
    vi.mocked(api.previewMerge).mockRejectedValueOnce(new Error('No connection.'))
    open('hdr')
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    fireEvent.click(screen.getByRole('checkbox'))
    const retry = delayPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Making a preview…')
    expect(button()).toBeDisabled()
    expect(api.mergePhotos).not.toHaveBeenCalled()
    await retry()
    fireEvent.load(await picture())
    expect(screen.getByRole('checkbox')).toBeChecked()
    expect(button()).toBeEnabled()
    const [first, second] = vi.mocked(api.previewMerge).mock.calls
    expect(second[1]).toEqual(first[1])
    expect(second[2]?.aborted).toBe(false)
  })

  it('can retry an unreadable preview for the chosen panorama shape', async () => {
    open('panorama')
    fireEvent.click(screen.getByRole('radio', { name: /^Flat/ }))
    fireEvent.error(await picture())
    expect(screen.getByRole('alert')).toHaveTextContent('Could not show the preview.')
    expect(button()).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1')
    fireEvent.load(await picture())
    expect(screen.getByRole('radio', { name: /^Flat/ })).toBeChecked()
    expect(vi.mocked(api.previewMerge).mock.lastCall?.[1].shape).toBe('flat')
    expect(button()).toBeEnabled()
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
    fireEvent.load(await picture())
    fireEvent.click(button())
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(button()).toBeEnabled()
    expect(onMerged).not.toHaveBeenCalled()
  })
})
