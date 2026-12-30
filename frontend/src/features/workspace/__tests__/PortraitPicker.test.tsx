import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { findPortraits, type PortraitPart } from '../../../shared/api/editTools'
import { PortraitPicker } from '../components/PortraitPicker'

vi.mock('../../../shared/api/editTools', () => ({ findPortraits: vi.fn() }))

const find = vi.mocked(findPortraits)
const box: [number, number, number, number] = [0.1, 0.3, 0.2, 0.4]
const eyes: PortraitPart = { kind: 'eyes', png: 'ZXllcw==' }
const lips: PortraitPart = { kind: 'lips', png: 'bGlwcw==' }
const hair: PortraitPart = { kind: 'hair', png: 'aGFpcg==' }

function open(free = 16) {
  const onCreate = vi.fn()
  const onCancel = vi.fn()
  const client = new QueryClient()
  const picker = (assetId: string, disabled = false) => (
    <QueryClientProvider client={client}>
      <PortraitPicker
        disabled={disabled}
        assetId={assetId}
        url={`/preview/${assetId}`}
        {...{ free, onCreate, onCancel }}
      />
    </QueryClientProvider>
  )
  const { rerender, unmount } = render(picker('first'))
  return {
    onCreate,
    onCancel,
    unmount,
    changePhoto: () => rerender(picker('next')),
    busy: (value: boolean) => rerender(picker('first', value)),
  }
}

const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))
const masks = () =>
  Array.from(document.querySelectorAll('mask image'), (el) => el.getAttribute('href'))

beforeEach(() => {
  find.mockReset()
})

it('previews the detected areas and only creates layers for the selected masks', async () => {
  find.mockResolvedValue([{ box, parts: [eyes, lips, hair] }])
  const { onCreate, busy } = open(2)
  expect(await screen.findByRole('img', { name: 'Detected areas' })).toHaveAttribute(
    'src',
    '/preview/first'
  )
  expect(screen.queryByRole('radiogroup')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Clothing' })).toBeNull()
  expect(button('Create layers')).toBeDisabled()
  expect(screen.getByText('Room for 2 more layers.')).toBeInTheDocument()
  click('Look closely')
  expect(button('Fit the photo')).toBeInTheDocument()
  click('Eyes')
  expect(button('Eyes')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('img', { name: 'Selected areas' })).toBeInTheDocument()
  expect(masks()).toEqual([`data:image/png;base64,${eyes.png}`])
  click('Lips')
  expect(button('Hair')).toBeDisabled()
  click('Fit the photo')
  expect(button('Look closely')).toBeInTheDocument()
  click('Eyes')
  expect(button('Eyes')).toHaveAttribute('aria-pressed', 'false')
  expect(button('Hair')).toBeEnabled()
  click('Hair')
  expect(onCreate).not.toHaveBeenCalled()
  busy(true)
  expect(button('Create 2 layers')).toBeDisabled()
  busy(false)
  click('Create 2 layers')
  expect(onCreate).toHaveBeenCalledWith([lips, hair], null)
  expect(find).toHaveBeenCalledTimes(1)
})

it('keeps only the active person’s masks and passes their number to the layer names', async () => {
  find.mockResolvedValue([
    { box, parts: [eyes] },
    { box, parts: [lips, hair] },
  ])
  const { onCreate } = open()
  expect(await screen.findByRole('radio', { name: 'Person 1' })).toBeChecked()
  click('Eyes')
  fireEvent.click(screen.getByRole('radio', { name: 'Person 2' }))
  expect(screen.queryByRole('button', { name: 'Eyes' })).toBeNull()
  expect(button('Create layers')).toBeDisabled()
  click('Lips')
  click('Create 1 layer')
  expect(onCreate).toHaveBeenCalledWith([lips], 2)
  expect(find).toHaveBeenCalledTimes(1)
})

it('cancels the request when leaving the picker or going to another photo', () => {
  find.mockImplementation(() => new Promise(() => {}))
  const { changePhoto, onCancel, unmount } = open()
  expect(screen.getByRole('status')).toHaveTextContent('Looking for portrait areas…')
  expect(find).toHaveBeenCalledWith('first', expect.any(AbortSignal))
  changePhoto()
  expect(find.mock.calls[0][1]?.aborted).toBe(true)
  expect(find).toHaveBeenCalledWith('next', expect.any(AbortSignal))
  click('Cancel')
  expect(onCancel).toHaveBeenCalledOnce()
  unmount()
  expect(find.mock.calls[1][1]?.aborted).toBe(true)
})

it('offers a retry on failure and suggests the brush when no face is found', async () => {
  find.mockRejectedValueOnce(Object.assign(new Error('Model unavailable'), { status: 503 }))
  find.mockResolvedValueOnce([])
  const { onCreate } = open()
  expect(await screen.findByRole('alert')).toHaveTextContent('Model unavailable')
  click('Try again')
  expect(await screen.findByRole('heading', { name: 'No face found' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Brush')
  expect(find).toHaveBeenCalledTimes(2)
  expect(onCreate).not.toHaveBeenCalled()
})
