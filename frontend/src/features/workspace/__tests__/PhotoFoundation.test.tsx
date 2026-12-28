import { render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { EditPanelContext, type EditPanel } from '../components/editContext'
import { PhotoFoundation } from '../components/PhotoFoundation'
import { createDefaultQuickFixState } from '../quickFixState'

vi.mock('../worker/useThumbRender', () => ({ useThumbRender: () => null }))

const thumbSrc = '/v1/assets/a/thumbs/256?v=1'
const pictureOf = (photo: object, profile: string | null) => {
  const plain = createDefaultQuickFixState()
  const saved = { ...plain, profile: { ...plain.profile, id: profile } }
  const panel = { photo: { id: 'a', thumbSrc, ...photo }, saved } as unknown as EditPanel
  const { container } = render(
    <EditPanelContext.Provider value={panel}>
      <PhotoFoundation chosen={false} onChoose={vi.fn()} />
    </EditPanelContext.Provider>
  )
  return container.querySelector('img')?.getAttribute('src')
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
