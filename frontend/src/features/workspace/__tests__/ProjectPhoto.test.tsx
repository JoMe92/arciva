import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ProjectPhoto from '../components/ProjectPhoto'
import { createDefaultQuickFixState } from '../quickFixState'
import type { Photo } from '../types'

const made = vi.hoisted(() => ({ url: null as string | null }))
vi.mock('../worker/usePhonePicture', () => ({
  usePhonePicture: (photo: Photo, state: unknown) => (photo.onPhone && state ? made.url : null),
}))
afterEach(cleanup)

const photo = (more: Partial<Photo>) =>
  ({
    id: 'p',
    name: 'IMG_1.jpg',
    type: 'JPEG',
    hasEdits: true,
    thumbSrc: '/small',
    previewSrc: '/large',
    ...more,
  }) as Photo
const shown = (more: Partial<Photo>) => {
  const state = createDefaultQuickFixState()
  state.exposure.exposure = 1
  render(<ProjectPhoto photo={photo(more)} state={state} />)
  return screen.getByRole('img', { name: 'IMG_1.jpg' }).getAttribute('src')
}

it('shows the edits of a photo of the phone, which no server puts into the small picture', () => {
  made.url = 'blob:edited'
  expect(shown({ onPhone: true })).toBe('blob:edited')
})

it('shows the photo of the phone in full size until its edits are there', () => {
  made.url = null
  expect(shown({ onPhone: true })).toBe('/large')
})

it('begins with the small picture of the server, which has the edits', () => {
  expect(shown({})).toBe('/small')
})
