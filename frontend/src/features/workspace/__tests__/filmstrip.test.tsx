import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DetailView } from '../components/Views'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'
import type { Photo } from '../types'
import { useThumbRender } from '../worker/useThumbRender'

vi.mock('../worker/useThumbRender', () => ({ useThumbRender: vi.fn(() => null) }))

const photo = (id: string, more: Partial<Photo> = {}) =>
  ({
    id,
    name: `${id}.jpg`,
    type: 'JPEG',
    tag: 'None',
    thumbSrc: `/v1/assets/${id}/thumb`,
    previewSrc: `/v1/assets/${id}/preview`,
    ...more,
  }) as Photo
const state = (edit: (state: QuickFixState) => void) => {
  const edited = createDefaultQuickFixState()
  edit(edited)
  return edited
}
/** What was asked for last for each photo. */
const asked = () =>
  Object.fromEntries(
    vi.mocked(useThumbRender).mock.calls.map(([id, url, adjustments]) => [id, { url, adjustments }])
  )

beforeEach(() => {
  vi.mocked(useThumbRender).mockClear()
  // jsdom cannot scroll.
  Element.prototype.scrollTo ??= vi.fn()
})
afterEach(cleanup)

it('shows the photos of the filmstrip with their saved edits', () => {
  const states: Record<string, QuickFixState> = {
    bright: state((edits) => (edits.exposure.exposure = 0.5)),
    acros: state((edits) => (edits.profile = { ...edits.profile, id: 'fujifilm-acros' })),
  }
  const items = [photo('plain'), photo('bright'), photo('acros', { type: 'RAW' })]
  render(
    <DetailView
      items={items}
      index={1}
      setIndex={vi.fn()}
      // The slider is still moving.
      quickFixState={state((edits) => (edits.exposure.exposure = 0.9))}
      savedStateOf={(id) => states[id] ?? null}
      adjusting
    />
  )
  const { plain, bright, acros } = asked()
  expect(plain.adjustments).toBeNull()
  expect(bright.url).toBe('/v1/assets/bright/thumb')
  expect(bright.adjustments?.exposure).toMatchObject({ exposure: 0.5 })
  expect(acros.url).toContain('/v1/assets/acros/developed/fujifilm-acros/thumb')
  expect(acros.adjustments).toEqual({})
  // Without a picture of the edits, the file stays.
  const tile = screen.getByRole('button', { name: /View bright/ })
  expect(within(tile).getByRole('img')).toHaveAttribute('src', '/v1/assets/bright/thumb')
})

it('uses the available preview only for the open photo in the strip', () => {
  const items = [photo('left', { type: 'RAW' }), photo('right', { type: 'RAW' })]
  const edits = state((value) => (value.profile = { ...value.profile, id: 'fujifilm-acros' }))
  const props = { items, setIndex: vi.fn(), savedStateOf: () => edits }
  const reduced = { ...items[0], previewSrc: '/cached/left', reduced: true }
  const view = render(<DetailView {...props} index={0} currentPhoto={reduced} />)
  expect(asked().left.url).toBe('/cached/left')
  expect(asked().right.url).toContain('/v1/assets/right/developed/fujifilm-acros/thumb')
  view.rerender(<DetailView {...props} index={1} />)
  expect(asked().left.url).toContain('/v1/assets/left/developed/fujifilm-acros/thumb')
})
