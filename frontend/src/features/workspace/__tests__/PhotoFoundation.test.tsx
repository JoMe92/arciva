import { render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { EditPanelContext, type EditPanel } from '../components/editContext'
import { PhotoFoundation } from '../components/PhotoFoundation'
import { createDefaultQuickFixState } from '../quickFixState'

const { drawn } = vi.hoisted(() => ({ drawn: vi.fn() }))
vi.mock('../worker/useThumbRender', () => ({
  useThumbRender: (_: string, src: string) => {
    drawn(src)
    return null
  },
}))

const thumbSrc = '/v1/assets/a/thumbs/256?v=1'
const previewSrc = '/v1/assets/a/preview?v=1'
const pictureOf = (photo: object, profile: string | null) => {
  const plain = createDefaultQuickFixState()
  const saved = { ...plain, profile: { ...plain.profile, id: profile } }
  const panel = {
    photo: { id: 'a', thumbSrc, previewSrc, ...photo },
    saved,
  } as unknown as EditPanel
  render(
    <EditPanelContext.Provider value={panel}>
      <PhotoFoundation chosen={false} onChoose={vi.fn()} />
    </EditPanelContext.Provider>
  )
  // From this file, the picture is drawn with the edits.
  return drawn.mock.lastCall?.[0]
}

it('shows the photo as its profile develops it, such as in black and white', () => {
  expect(pictureOf({ type: 'RAW' }, 'fujifilm-acros')).toContain(
    '/v1/assets/a/developed/fujifilm-acros/thumb?v=1'
  )
  expect(pictureOf({ type: 'RAW' }, null)).toContain(thumbSrc)
  // No server has it yet.
  expect(pictureOf({ type: 'RAW', onPhone: true }, 'fujifilm-acros')).toBe(thumbSrc)
  expect(pictureOf({ type: 'JPEG' }, null)).toBe(thumbSrc)
})
